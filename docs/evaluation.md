# AI and usability verification

## Reproduce locally

Use the locked dependency tree on Node 22.16 or later. From the project root, run the following commands.

```sh
npm ci
npm run weights
node --import tsx --test tests/analysis.test.ts
npm run evaluate -- --development
npm run evaluate
```

The weights script fetches three public files from [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) only if the pinned files are missing or damaged. It copies the locked ONNX runtime files from local packages. On startup inference checks every file against the SHA-256 manifest. Missing or changed assets stop analysis. Model inference makes no network calls and requires no paid AI credentials.

## Findings and limits

MiniLM produces normalized sentence vectors. Topic classification combines nearest example similarity with supporting phrases. Domain-specific suggestions such as travel changes require a relevant source term. An unmatched group may propose an exploratory topic when distinct comments have similar vectors and shared wording. The classifier can abstain. Up to four passages of 260 characters are considered per long record and up to two topics returned. Untagged language is assumed eligible for English analysis. Other identified languages and obvious prompt directives go to manual review.

Goal, barrier, benefit, workaround and reported action are source spans extracted with English rules. Ratings serve only as supporting sentiment signals. Sentiment and extraction can miss irony, negation and paraphrases. Experiment wording uses templates. Each recommendation is a hypothesis. The validation step checks source membership, exact spans, observations derived from them, all counts, trend windows, recommendation text and references. It does not certify that the model chose the right topic.

Review share compares two complete, non-overlapping 14-day UTC windows excluding today. Each source, product, region and language has its own denominator of unique written reviews. Exact normalized repeats are counted once per comparison stratum. Only a complete, current, eligible feed with at least 50 reviews in each period, at least five recent mentions and a rise of five percentage points can raise an alert. A threshold crossing warrants inspection and cannot prove a product change caused it.

The oldest instant in either window must still be covered. An observation expires at its timestamp plus the retention period, so 28 days of rolling retention already loses part of the first day by noon UTC. Review trends need at least 29 days of retention. Release comparisons skip the release day and need at least 30 days immediately after the second period closes, with more for older releases. Both also require recorded continuous coverage from the start of the first day. Extending retention cannot recover deleted records.

Priority favors repeated first-party friction corroborated by a matching event and a competitor report, then repeated first-party reports, cross-product complaints and isolated reports. A suggested test needs at least two distinct first-party friction reports and one competitor friction report in the focus market. High strength additionally requires the matched first-party barrier event to have at least two occurrences. These are conservative screening rules. Neither repeated reports nor an event count establish severity, prevalence or demand. Always inspect the event denominator. The question and alternatives guide the reviewer and do not change the rankings. Only complaints and positive accounts from the focus market determine whether complaints outnumber praise for a test. A correction cost experiment also requires language about a correction or related action in the focus market. Strength describes an evidence tier. It has no calibrated probability. Paused, expired and unauthorized inputs are omitted. A single story triggers investigation at most. Positive-only accounts prompt monitoring. Release notes and counts alone cannot justify a change. Check trial context, alternatives, effort and possible harm before approving a recommendation.

## Synthetic check on 19 December 2026

The development sample contained 40 authored examples, with 39 matching primary topics against 30 for the first-match keyword baseline. A separate 60-example synthetic set was reserved before classifier tuning. The first run matched 57 primary topics against 46 for the keyword baseline. Topic precision below uses only primary predictions. Unclassified or novel topics are scored as Other. The three misses were abstentions on one correction and two delivery cases.

| Topic | Correct / predicted | Correct / expected |
|---|---:|---:|
| Correction costs | 11 / 11 | 11 / 12 |
| Export and delivery | 10 / 10 | 10 / 12 |
| Account access | 10 / 10 | 10 / 10 |
| Travel date changes | 5 / 5 | 5 / 5 |
| Other | 5 / 8 | 5 / 5 |

The same author wrote the topic examples, development set and holdout. Their wording and subject matter overlap. This is a repeatable software check with a simple keyword baseline. Repeated runs on these fixed examples provide no fresh evidence. It measures one primary topic per record and leaves secondary topics, sentiment, evidence extraction, missed risks and proposed interventions unscored. For example, "Other" combines a deliberate abstention with an exploratory label.

Other named categories had fewer than ten predictions each. The script prints all per-topic counts and flags undersampled labels. No independently labeled consumer data, human adjudication, behavioral model evaluation or field performance claim is implied. Before client use, repeat with independent consented examples, separate product and duplicate families across splits, assess every displayed quote, verify market coverage and compare downstream decisions with a blinded human baseline. Correct topic predictions alone cannot validate a recommendation.

## Research rehearsal

Open Settings in a private workspace named VidLash or Gateleaf. Open task starts a facilitator-led simulation. Use the current balance or plain checklist as variant A. Variant B previews the debit or flags the affected trip items. Use independent participants per arm to avoid revealing the answer in advance. The fictional debit is two of twelve credits. In the trip exercise the hotel, insurance and visa draft need attention, while the return flight is unchanged.

Practice mode never writes evidence. To observe a real consenting adult, keep the screen private and read the task aloud. Confirm authorization, choose the recorded answer, mark assistance, check the exact summary and confirm before saving. Saving creates one first-party event for correct unaided completion, either 1 of 1 or 0 of 1. Only a task outcome, variant and assistance status are included with standard source metadata. This measures performance in a simulated task. It does not establish that a creator exported a real video, that a traveler purchased a service, or that a treatment improved conversion.
