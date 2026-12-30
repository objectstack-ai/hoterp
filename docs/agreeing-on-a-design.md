# How a design is agreed to

[`AGENTS.md`](../AGENTS.md), *How a stage is built*, says that Fable reads every design, that a second calculation works out its examples, and that the product owner agrees
to it before it is merged. This page says how it is brought to them. It holds for the design of a stage, for a batch of additions, and for a single question.

## The steps

1. **Collect.** A question that no design answers, found on a card or in a review, goes as a comment on [#422](https://github.com/objectstack-ai/hoterp/issues/422). A batch takes from there.
2. **A design session looks up what mainstream systems do**, in their official documentation, within the limits of *Reference products and their licences*. (Yibo Wang, 2026-12-26, on a bare question:
   「你要分析如何合理啊，以及主流平台的做法。」)
3. **Open the pull request as a draft.** Fable reads it, the second calculation works out the examples, and both opinions are worked in.
4. **Bring it to the product owner** once Fable has passed it, not before. They get a page in Chinese and a question with the possible answers, one of them recommended.
5. **Merge after their yes.** That Fable has passed it is not enough (Yibo Wang, 2026-12-28: 「设计需要和我沟通。」). ⛔ When a later review changes what a rule says, and not only its
   words, they are asked again.
6. **Tell those who build on it**: whoever writes the code, and whoever writes the second calculation.

## The page

It is one page. What people will do differently in their daily work comes first. For each point it says:

- the problem, with an example in numbers;
- what mainstream systems do, with a link to the page of their documentation, or that nothing was found;
- what is proposed, why it is reasonable, and what is worse with it.

## A single question

**Fable analyses it first, however small it is** (Yibo Wang, 2026-12-30, about a card with two small questions that Fable had not read:
「应该用fable 分析了再和我沟通」). It then has the same three parts as a point on the page, and is never asked bare. Where there is no pull request yet, Fable gets the question, the
rules that it touches and what mainstream systems do.

## While writing

- **Older text is the usual fault, not the new one.** Look for sentences elsewhere that the change makes wrong: the same rule in the design of another stage, the tables of objects and of
  who may do what, and *Missing in the platform*.
- **Take the numbers of new examples after looking at `main` and at the open pull requests**, and run `scripts/check-examples.sh origin/main` after every merge of `main`.
- **A target of speed is measured before it is written**, on the machine of the acceptance: the slowest of some 36 presses, and the first one after a start.
