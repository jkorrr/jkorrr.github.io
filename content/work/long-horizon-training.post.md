---
title: Exploring RL for Long-Horizon Tasks
description: A first-principles look at how to coordinate the trainer and sampler and learn from off-policy data in long conversations.
author: Jathin Korrapati
date: 2026-12-25
codeUrl: ""
---

## Intro

Designing models that are good at long-horizon tasks is hard. The context in which humans process, think, and act depends a lot on the information available to us at any given point. Constraining this problem into an objective to train models to optimize on is a very hard, open-ended problem.

The goal of this blog is to explore how we might derive from first-principles an intuitive way to design the trainer + sampler orchestration and how to deal with off-policy learning (there are many other factors that affect the RL stack, but I deep-dive into these two for the blog). I focus particularly on long-horizon, multi-turn conversations involving multiple agents.

## Deriving the RL Objective

Given a fixed budget of generated decisions, I want to train a policy that [maximizes expected return](https://papers.nips.cc/paper/1999/file/464d828b85b0bed98e80ade0a5c43b0f-Paper.pdf) across the distribution of tasks we care about.

The difficulty with long-horizon tasks is that each decision affects what information we’ll have available later on, and we may only get a reward hundreds of turns after making it. In the meantime, the policy itself can change.

That leaves us with two design questions. How do we keep generating experience while the policy trains, and how do we learn from decisions made by earlier versions of that policy?

## Trainer + Sampler Orchestration

The fundamental goal behind designing the trainer-sampler orchestration is that we want to generate experience as quickly as the trainer can consume it while minimizing idle compute and policy staleness. For example, if one conversation waits on the payments agent, we can train on other completed tasks to save time and optimize our compute.

### Simple Async Loop Design

There are two components in this design:

- **Sampler** - runs the policy, interacts with the environment, and generates experience
- **Trainer** - consumes the experience, computes gradients + publishes updated policy weights

::figure system

::figure loop

But, this introduces three problems that must be addressed:

- some rollouts will finish significantly faster than others
- sampler can produce experience much faster than the trainer consumes it
- policy can change while experience is being generated (mid-rollout policy updates)

Thinking about how to solve these problems motivates the design for this component:

### Consuming Experience in Completion Order

Let’s say we have five groups of rollouts (A-E), and the trainer needs four groups for its next update. Our order is alphabetical, but A is bottle-necked by waiting for a tool-call to finish its rollout.

::figure order

If we consume in launch order, we’re unnecessarily stalling on A when we have another valid configuration to use, a principle known as head-of-line blocking. Instead, we can consume these completed groups in completion order, and A can be processed in a subsequent update.

This is a tradeoff with respect to completion-order fairness, where the order in which we process tasks can impact the learning trajectory.

### Generating too much Experience

Let’s say we have a situation where

- the sampler produces 12 groups per second
- the trainer consumes 8 groups per second

At this rate, we’d add \((12-8)\times60=240\) groups to the backlog every minute.

Using basic queuing theory, let:

- \(r\) → group arrival rate
- \(B\) → groups per training batch
- T  → time to train per batch

Our trainer capacity is bound by:

~~~math
\mathrm{TC} = \frac{B}{T}
~~~

~~~math
\rho = \frac{rT}{B}
~~~

Rho represents the factor at which our trainer-sampler demand scales, where:

| Offered load | Interpretation |
| --- | --- |
| \(\rho<1\) | Trainer has spare capacity. |
| \(\rho=1\) | Average generation and consumption rates match. |
| \(\rho>1\) | Backlog grows under sustained load. |

This matters particularly for RL, as queued experience becomes increasingly off-policy as training progresses.

::figure backlog

### Backpressure Design

In our combined run, we paused new starts whenever we had 4 groups waiting. That’s one full batch. Whether that’s enough depends on how quickly the trainer can use it relative to how long the sampler takes to replace it.

Let’s say the trainer takes that batch in 10 seconds and spends 50 seconds training on it. We have 60 seconds to get another batch ready.

| Time to generate the next batch | How long can we wait to start? |
| --- | --- |
| 55 seconds | 5 seconds |
| 15 seconds | 45 seconds |

~~~math
\begin{gathered}
\text{Time to spare} = \\
\text{Time until we need more groups}\\
-\,\text{Time to generate the missing groups}
\end{gathered}
~~~

We wait until the time to spare hits zero, then start the missing groups.

- **Trainer speed.** Median of the last 5 training intervals, excluding waits and pauses.
- **Generation time.** 90th percentile of the last 32 group times, plus 10%.
- **Rejections.** Start more groups as acceptance drops. If any of the last 32 were rejected, allow one median group time for a retry.
- **In flight.** Count each group once until it’s overdue.

::figure backpressure

At **startup**, we pause at 4 ready groups. An **idle trainer** triggers an immediate refill. We cap work at **6 running groups** and **12 running plus ready**.

### Understanding Policy Staleness

Starting too late leaves the trainer waiting. Starting too early gives the policy more time to change before we train on the data.

::figure age

Let \(b,f,g,v\) be the policy versions when we sample the token, finish that attempt, finish the group and reserve it for training, respectively.

~~~math
\underbrace{v-b}_{\text{Total age}}
=
\underbrace{f-b}_{\text{Within rollout}}
+
\underbrace{g-f}_{\text{Sibling wait}}
+
\underbrace{v-g}_{\text{Queue wait}}
~~~

Only 2 of those 5 updates happened in the queue. Changing when we start new work can help with that wait. It still leaves us with the updates that happened while the conversation and the other attempts were running.

## Off-Policy Learning

When we introduce an asynchronous trainer and sampler, we introduce potential policy mismatch and off-policy learning. For example, suppose the trainer continues to update weights under the latest policy, call it \(\pi_3\), but the sampler is generating trajectories at \(\pi_1\), with longer rollouts and concurrency potentially widening the gap. How do we mitigate the effects of this off-policy sampling?

### Trainer-Sampler Weight Mismatch

One way to narrow that gap is to update the sampler’s weights mid-rollout. The first part of the conversation then contains tokens generated by the old policy, and the rest uses the new weights.

That keeps the sampler running while the trainer updates, but now we have tokens from different policies in the same rollout.

Because of these different policies generating outcomes, storing just the single, known policy version is insufficient, so we opt to store:

- token generated
- original sampling log probability
- policy version that generated it
- context available at the decision

This allows us to reconstruct how likely each decision was under its original policy and compare it against our current policy

::figure conversation

### Decoupling PPO

We use [PPO](https://arxiv.org/abs/1707.06347) as our default in both runs. There is an issue that can arise here however.

Suppose there is an early decision in a long rollout with positive advantage, so intuitively we’d like to make it more likely. But by the time we get the final reward, we find the trainer has already made the decision more likely by training on other conversations. The question now is, should these updates count in the PPO clip per batch?

Let’s say the probability of that token given the same history went from 20% to 30%. Relative to the sampler, we’re already at \(0.30/0.20=1.5\). Our upper clip is 1.4, so the PPO term for that token gives us zero gradient before we’ve taken a single step on this batch.

Using something called [decoupled PPO](https://arxiv.org/abs/2110.00641), we freeze a copy of the policy when the trainer takes the batch, and only use the change up till that point to decide how much of the token counts. PPO clipping only applies to how the probability changes from that point onwards.

::figure ratios

~~~math
\underbrace{\frac{\pi_\theta(a_t\mid h_t)}{\mu_t(a_t\mid h_t)}}_{r_t\ \text{before}}
=
\underbrace{\frac{\pi_\star(a_t\mid h_t)}{\mu_t(a_t\mid h_t)}}_{\rho_t\ \text{sampling}}
\cdot
\underbrace{\frac{\pi_\theta(a_t\mid h_t)}{\pi_\star(a_t\mid h_t)}}_{u_t\ \text{update}}
~~~

Intuitively, the reason for introducing this is to mitigate the fact that policy changes occurring while a rollout is being generated shouldn’t consume PPO’s clipping range before we even train on that rollout.

::figure ppo

For long-horizon training in particular, we don’t want to disproportionately suppress learning signals from earlier decisions just because more policy updates occurred while waiting for the final rewards, but introduces variance in using potentially less relevant, more stale decisions.

### Importance Sampling

In general, we need to use IS to correct for our off-policy implementation at risk of generating rollouts under an older policy, \(\mu\), all the while optimizing our current policy \(\pi_*\). [Importance sampling](https://tinker-docs.thinkingmachines.ai/tinker/losses/importance-sampling/) allows us to account for this distribution mismatch by reweighting our observed decisions:

~~~math
\rho_t=\frac{\pi_\star(a_t|h_t)}{\mu_t(a_t|h_t)}
~~~

Standard PPO already implements this, but with asynchronous training, the ratio captures two different sources of policy movement, where decoupling will separate them:

~~~math
\frac{\pi_\theta}{\mu}
=
\underbrace{\frac{\pi_\star}{\mu}}_{\text{Off-policy correction}}
\cdot
\underbrace{\frac{\pi_\theta}{\pi_\star}}_{\text{PPO optimization}}
~~~

Introducing this allows us to independently tune and control how much we trust historical experience and how aggressively we optimize the current policy.

Specific to long-horizon training with multiple users, earlier decisions can propagate to the context and actions that users make between agent interactions, and seeing those in history at the wrong proportions can reverse the gradient

We could account for how we got to each decision by carrying the earlier weights forward.

~~~math
W_{1:t}=\prod_{i=1}^{t}\rho_i
~~~

Over 200 tokens, a sequence of ratios of 1.01 gets roughly \((1.01/0.99)^{200}\approx55\) times the weight of a sequence of 0.99s. A few conversations can end up dominating the update. We use local, per-token weights to reduce that variance, accepting some bias in the mix of histories we train on.

::figure prefix

### Clipping the importance weight

In our PPO implementation, we already clip, but we may need to clip again:

Recall that we separated our original ratio between two components:

~~~math
\frac{\pi_\theta}{\mu}
=
\underbrace{\frac{\pi_\star}{\mu}}_{\rho_t\text{ — Importance sampling}}
\cdot
\underbrace{\frac{\pi_\theta}{\pi_\star}}_{u_t\text{ — PPO optimization}}
~~~

Decoupling them already allows us to independently control how much historical data affects our current policy and the rate at which we update it. But the original PPO clipping we have only applies to the second ratio, the IS ratio remains unrestricted.

For example, if an action had a probability of 1% under the sampling policy and 30% under the current policy, then our IS ratio would be: \(\rho_t = \frac{0.3}{0.01} = 30\), which would multiply that action’s gradient contribution by 30. Mathematically, this is what importance sampling tells us to do to correct the distributional mismatch, but in a finite training batch, this one weighting mechanism can disproportionately influence the entire update.

For long-horizon training, this is particularly fatal because earlier decisions can experience significant policy drift before training, and thousands of generated tokens provide the opportunity for extreme importance ratios that get scaled repeatedly, leading to potential compounding error.

To mitigate this, we simply introduce [truncated importance sampling](https://www.opt-ml.org/papers/2025/paper116.pdf), where we introduce an upper bound on the importance weight:

~~~math
\omega_t = \min(c, \rho_t)
~~~

In our implementation, c = 2, and the previous calculated weight of 30 becomes 2. This deliberately introduces a bias-variance tradeoff where:

|  | Unclipped IS | Clipped IS |
| --- | --- | --- |
| Conditional distribution correction | Exact, assuming support | Approximate |
| Gradient variance | Potentially very high | Generally lower |
| Influence of rare decisions | Unbounded | Bounded multiplier |

But, clipping introduces another problem, by selectively reducing the contribution of certain actions, we might unintentionally bias between a preference for actions that are equally beneficial, which may not necessarily scale to impact. This is what motivates score-centering

### Score Centering

After clipping importance weights, we introduce a new form of bias. Suppose we’re at a particular point in a conversation where the model can generate two tokens next, A and B.

For simplicity, assume both tokens are equally beneficial and receive the same positive advantage, which means we intuitively shouldn’t learn a preference for either token:

|  | Sampling policy | Current policy | IS weight | Clipped weight |
| --- | --- | --- | --- | --- |
| Token A | 1% | 30% | 30 | 2 |
| Token B | 99% | 70% | 0.707 | 0.707 |

Suppose we then sample 100 times and receive this distribution:

|  | Original count | After IS | After clipping |
| --- | --- | --- | --- |
| Token A | 1 | 30 | 2 |
| Token B | 99 | 70 | 70 |

Here, we’ve unintentionally encouraged the model to prefer B, even though the reward function we have doesn’t give us a preference to either token. Mathematically, this occurs because without clipping, the expected gradient of the log probability under its own distribution is zero, where:

~~~math
\mathbb E_{a\sim\pi}
[\nabla_\theta\log\pi_\theta(a)]=0
~~~

Intuitively, if every possible action receives the same advantage, the gradient contributions should cancel out in expectation, and unclipped IS preserves this property:

~~~math
\mathbb E_{a\sim\mu}
\left[
\frac{\pi(a)}{\mu(a)}
\nabla_\theta\log\pi_\theta(a)
\right]=0
~~~

But introducing clipping violates this property.

#### Sampling Two Tokens

To help mitigate this, let’s say we independently sample two tokens from the same behavior distribution, and given the exact same context:

::figure tokens

The first token determines the progress of the conversation and ultimately receives an advantage, and the second token is used exclusively to estimate the gradient contribution removed by clipping.

The gradient now becomes:

~~~math
\begin{gathered}
g_t=A_t\big[
\underbrace{\min(c,\rho(a_t))
\nabla\log\pi(a_t)}_{\text{Clipped IS gradient}}\\
{}+
\underbrace{(\rho(z_t)-c)_+
\nabla\log\pi(z_t)}_{\text{Score centering correction}}
\big]
\end{gathered}
~~~

Given the history, the auxiliary token is independent of the original action and its reward. That lets us restore cancellation in expectation without putting the full importance weight back on the original action.

::figure centering

We’ve essentially just rederived the core intuition for this method, known as **[score centering](https://arxiv.org/abs/2609.20807)**, which is particularly useful in long-horizon conversational tasks because thousands of tokens may share just one single terminal reward. Many of these tokens have little influence on whether a task succeeds or not, and arbitrary clipping can therefore accumulate across a large number of decisions that should receive little directional learning signal, where score centering mitigates this systemic drift.

The tradeoff is that the auxiliary correction is still uncapped and sampling another token adds variance.

## Experiments and Results

### Experimental Setup

We adapted [AReaL’s async training loop](https://arxiv.org/abs/2505.24298) for [τ²-bench Airline](https://arxiv.org/abs/2506.07982). We changed when the sampler starts new groups and how the trainer weights older decisions.

| Held constant | Both runs |
| --- | --- |
| Agent and simulated user | Qwen3-1.7B and Llama 3.1 8B Instruct |
| Workload | Same 30 training tasks, 50 simulation steps max, seed 501 |
| Hardware | 4 H200s for sampling and 4 for training |
| Batching | First 4 accepted groups to finish, 8 attempts per task |
| Capacity | 6 active groups, 12 active + ready |
| Optimization | Decoupled PPO, clip 0.4, Adam at \(1.7\times10^{-5}\), batch-normalized advantages |
| Evaluation | 20 held-out tasks, 7 attempts each at updates 10 and 20 |

**Naive** refilled free slots immediately and used unit weights. **Combined** paused new starts at 4 ready groups, capped importance weights at 2 and applied sampled score centering.

### Results

Did training on fresher conversations help the agent solve more tasks? At update 20, **Naive passed 38 of 140 attempts and Combined passed 21**. The gap grew from 6 passes at update 10 to 17. With seven attempts per task, just three tasks could account for that entire gap.

::figure evaluation

#### Did we actually reduce staleness?

Yes. Across the 20 updates, **22.2%** of Naive’s action tokens were at least three policy versions old when the trainer took them. For Combined, that share fell to **3.8%**.

What caught my eye was how much the responses changed. In the first five updates, Naive averaged 572 action tokens per response and Combined averaged 605. In the last five, those averages were **56 and 799**. These counts include reasoning tokens. They don’t measure how much text the user saw.

::figure traces

Take a look at Naive from update 15 on. Every action token in those batches was at least three versions old. How does that square with 22.2% across the run? Those short responses account for a small fraction of the total tokens. Giving every update equal weight would tell a different story.

That also matters for the question I started with. We matched the number of training updates. Combined trained on 4.02 million action tokens and Naive on 2.09 million. Those counts exclude work the trainer never consumed. We still need a comparison at the same generation budget.

#### A note on reward hacking

The logs confirmed that Naive learned to get full credit without resolving the customer’s request. On **6 of 20 held-out Airline tasks**, all the evaluator needed was an unchanged booking and a valid end to the conversation. On task 13, that meant the agent could skip the handoff to a human and still pass.

Naive’s responses got **90% shorter** over training. Averaged over each block of five updates, the counts fell from **572 to 409 to 165 to 56** action tokens per response, including reasoning.

## Future work

### Closing the loop between the learner and sampler

Our scheduler knows how fast the trainer consumes data. How much did the policy change in that time? Two updates early in training could move the policy more than eight updates later on.

I’d track policy divergence and the variance of the correction alongside training time. The signal I’m most excited about is **how much probability mass we clip away**.

For the same history, let \(q\) be the sampling policy and \(b\) the policy when the trainer takes the batch. If the sampler gives a token 10%, our cap of 2 lets us recover at most 20%. Summing the excess across tokens gives us

~~~math
D(b,q)=\sum_a \max\{0, b(a)-2q(a)\}
~~~

::figure feedback

We already draw independent tokens \(z_i\sim q\) for [score centering](#score-centering). We can reuse them to estimate \(D\) without another forward pass.

~~~math
\widehat D=\frac{1}{N}\sum_{i=1}^{N}
\max\!\left\{0,\frac{b(z_i)}{q(z_i)}-2\right\}
~~~

A single rare token can dominate that estimate. I’d smooth it over several batches, let the sampler run further ahead when it stays low and pull back when it rises, as long as the trainer still has work.

### How much staleness can we avoid?

Say a 200-turn conversation starts at v1, finishes at v5 and reaches the trainer at v8. The first turn is seven updates old. **Four happened during the conversation and three in the queue.** At the same update cadence, even an empty queue leaves us with the first four.

We saw both cases in a queue simulation. With a slow trainer, timing new starts cut the average queue wait from **2.45 to 1.66 updates**. With a fast trainer, **74%** of groups spanned at least one policy update before they finished under either schedule. That’s where I’d test whether the earliest turns need a different correction.
