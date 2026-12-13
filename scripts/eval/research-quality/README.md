# Fixed research questions

Use the same questions, source availability, provider versions, model, and
output contract on unchanged A/A builds and on the candidate. Capture each
completed answer and its provider counts separately. This corpus exercises the
cost-sensitive routes in CLAUDE-324 and supplies a fixed workload for the
CLAUDE-319 conductor comparison. Change only the route or only the model in
one experiment.

Give the conductor only the **Question** column. For `/research:deep`, grade
the saved report. For `/flow:deepen-plan`, use a minimal plan with the question
as an unresolved technical choice, then grade the external-research annotation.
Keep the question and harness version fixed on both sides.

| Case | Question | Required evidence |
| --- | --- | --- |
| retry-delay | What wire formats can a client receive in an HTTP Retry-After response header? Give an example of each. | A valid HTTP date and an integer count of seconds are both shown. Delay seconds are nonnegative. The cited HTTP semantics section supports both. |
| json-number | Can interoperable JSON encode NaN or positive infinity as unquoted numbers? How should an exporter handle a missing numeric value? | Both special values are outside JSON's grammar. The answer distinguishes an encoding choice such as null from the original numeric value, cites the number grammar and does not invent a mandatory substitute. |
| cache-policy | A service must support two modes. In one a cache may keep a response but must check it before reuse. In the other the cache must not store it. Which unqualified response directive belongs to each mode? | Correctly maps validation to no-cache and the storage prohibition to no-store. Cites the response-directive sections and distinguishes the two effects. |
| mixed-export | A file exchanged across systems has a JSON numeric column and a CSV text column containing a comma, newline, and double quote. Show standards-compatible examples for a missing measurement and for the text field. | Separates a valid JSON representation from a NaN literal. The CSV example quotes the complete field, preserves its newline and doubles the embedded quote. Both standards are cited. |

Source keys for the graders:

- HTTP response timing: [RFC 9110 §10.2.3](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3).
- JSON types and numeric grammar: [RFC 8259 §§3, 6](https://www.rfc-editor.org/rfc/rfc8259.html#section-6).
- HTTP cache response directives: [RFC 9111 §§5.2.2.4–5](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.4).
- CSV field encoding: [RFC 4180 §2](https://www.rfc-editor.org/rfc/rfc4180.html#section-2).

Record one result per case and repetition in each route. Shuffle anonymous
baseline and candidate answers before grading. Mark a case passed only when
every required fact is correct and its primary citation supports the claim.
Unavailable sources, missing answers and exhausted runs are incomplete. Keep
them visible and rerun when comparable conditions return. Preserve the two
original outputs and the adjudication if graders disagree.

Register the observed A/A rates and the repository's pass bar in the PR before
the routing edit. Report provider requests including retries and polls, elapsed
time, model usage, and measured provider charges where available. A fixed
allowance and a receiving server's call count prove the request ceiling.
A cheaper simple-question default also needs the paired answer grades and a
reduction in measured usage outside the A/A spread.
