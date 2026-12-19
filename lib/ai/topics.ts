// These are comparison examples and proposed interventions, never source material.
// The encoder ranks competing interpretations of a passage. Domain-specific
// experiments additionally require a concrete term so they cannot leak into
// unrelated products simply because words like "change" or "date" match.
export type Topic = {
  theme: string
  anchors: string[]
  cue: RegExp
  requires?: RegExp
  title: string
  hypothesis: string
  test: string
  metric: string
  guardrail: string
}

export const topics: Topic[] = [
  {
    theme: 'Correction costs',
    anchors: [
      'I used up my credits fixing mistakes the AI made. I want to know the cost of a retry before I pay.',
      'It charges for every redo. Previewing the credit balance before a change would help.',
      'I had to pay again just to regenerate a single scene.',
      'Fixing the spelling in my subtitles took another credit from my account.',
      'Revising one word was free. My balance stayed the same.',
      'They billed me for each attempt at changing the voice track.',
    ],
    requires:
      /\b(?:credits?|tokens?|charged?|charges|costs?|billed|pay(?:ing)?|paid|debit|balance|price|free|fee|deducted|refunded)\b/i,
    cue: /\b(?:credits?|tokens?|debit|pay(?:ing)? (?:again|twice)|charged twice|cost per (?:edit|change|retry))\b/i,
    title: 'Show the cost before a correction',
    hypothesis: 'People may finish more revisions when they can predict the cost of a change.',
    test: 'Show exactly how many credits the edit will cost and how many will remain. Compare with the current screen. Charge the same amount in both versions.',
    metric: 'Share of people starting a revision who finish within 24 hours',
    guardrail: 'Unexpected charges, unchanged content and cost per successful revision',
  },
  {
    theme: 'Plan & billing clarity',
    anchors: [
      'My subscription auto renewed and I cannot cancel it or get a refund.',
      'The price is too high. It was unclear which features were included on my plan.',
      'I was surprised by a paid upgrade after the free trial.',
    ],
    cue: /\b(?:pricing|expensive|costly|subscription|trial|money|renew\w*|afford\w*|plan price|monthly fee|refund\w*|overpriced|upgrade|paywall|billing)\b/i,
    title: 'Clarify what the plan includes',
    hypothesis: 'Showing terms before commitment could reduce unintended purchases.',
    test: 'Compare the current plan screen with a version showing the renewal date, full price, included actions and cancellation route.',
    metric: 'Share of plan viewers who can correctly explain renewal and limits',
    guardrail: 'Refunds, cancellation completion and unintended purchases',
  },
  {
    theme: 'Travel date changes',
    anchors: [
      'Moving our flight date meant checking the hotel, insurance and visa draft all over again.',
      'The itinerary changed. Our departure and arrival dates no longer match all the bookings.',
      'Rescheduling a family trip affected several documents and reservations.',
    ],
    requires:
      /\b(?:insurance|flights?|visa|travel\w*|bookings?|trip|itinerary|hotel|arrival|departure|reservations?|passport\w*|tickets?)\b/i,
    cue: /\b(?:flights?|itinerary|check-in|hotel|arrival|departure|reschedul\w*|dates?)\b/i,
    title: 'Flag what changes when a trip moves',
    hypothesis: 'Group organizers may catch more mismatches when a date change highlights affected bookings.',
    test: 'Move a fictional group arrival by one day. Compare a plain checklist with a view highlighting only the documents that need attention.',
    metric: 'Share of organizers who correctly identify every affected booking',
    guardrail: 'False alarms, missed changes and accidental disclosure of personal records',
  },
  {
    theme: 'Document readiness',
    anchors: [
      'I had to upload the same proof more than once and still did not know what documents were missing.',
      'We could not tell who still needed to submit their paperwork.',
    ],
    requires:
      /\b(?:files?|passport\w*|forms?|visa|paperwork|uploads?|documents?|checklist|proof|applications?)\b/i,
    cue: /\b(?:documents?|paperwork|passport\w*|checklist|resubmit\w*|reupload\w*)\b/i,
    title: 'Mark missing items on the checklist',
    hypothesis: 'A clear reason for each incomplete item may reduce repeat submissions.',
    test: 'Use fictional forms with one missing field. Compare a generic status with one that names what to correct and who owns the next step.',
    metric: 'Share of participants completing the checklist on their first attempt',
    guardrail: 'False completion signals and requests for unnecessary documents',
  },
  {
    theme: 'Creative control',
    anchors: [
      'I only want to edit one scene. The rest should stay exactly as it was.',
      'I need undo and a way to restore the previous version after regenerating a section.',
      'The automatic edit removed clips and I cannot adjust the cut manually.',
      'I rearranged the shots on my timeline and kept the music and captions in sync.',
      'After I shortened the ending the app replaced the rest of my footage.',
      'I can fine tune the timing, move text and drag each layer exactly where I want it.',
    ],
    cue: /\b(?:undo|redo|versions?|manual control|revert\w*|one scene|single clip|scene editor|timeline|keyframes?|reorder|trim\w*|unchanged|overwrite\w*)\b/i,
    title: 'Keep unrelated work intact during edits',
    hypothesis: 'A scoped, reversible change may prevent people from abandoning a revision.',
    test: 'Ask people to change one detail. Compare the existing control with an explicit selection, a before-and-after preview and undo.',
    metric: 'Share completing the requested change without redoing other work',
    guardrail: 'Unintended changes and unrecoverable work',
  },
  {
    theme: 'Output accuracy',
    anchors: [
      'The generated result got the facts wrong and ignored the prompt.',
      'The captions have typos and the voice mispronounces important words.',
      'The AI answer is misleading. I cannot trust the result without checking it.',
    ],
    cue: /\b(?:accuracy|hallucinat\w*|inaccurate|incorrect|misspell\w*|mispronounc\w*|typos?|misleading|wrong answer|wrong facts?|factual|pronunciation)\b/i,
    title: 'Catch errors before publishing',
    hypothesis: 'A targeted accuracy check may reduce the effort needed to verify a result.',
    test: 'Use the same reviewed inputs in both flows. Show one group a review step for uncertain details and have independent reviewers score final results.',
    metric: 'Share of completed results passing independent accuracy review',
    guardrail: 'Material errors, completion time and abandonment',
  },
  {
    theme: 'Export & delivery',
    anchors: [
      'I cannot download or save the finished project to my phone.',
      'The app put a watermark on my final video. The export format was not supported.',
      'I spent time creating something only to discover I could not share the result.',
      'The final file plays with sound and picture on other devices.',
      'The saved movie did not appear in the camera roll or gallery.',
      'Sending a high resolution copy to my client worked on the first try.',
    ],
    cue: /\b(?:export\w*|download\w*|watermark\w*|mp4|mov file|camera roll|video file|file format|render\w*|save as)\b/i,
    title: 'Find where the export fails',
    hypothesis:
      'The cause is unverified. A failure may happen while creating, transferring or opening the file.',
    test: 'Reproduce the reported export on the same device. Check whether the file finishes, downloads and opens. Identify the failing step before changing the interface.',
    metric: 'Share of started projects with a verified usable download',
    guardrail: 'File integrity, unwanted watermarks and time to completion',
  },
  {
    theme: 'Processing speed',
    anchors: [
      'It takes forever to load. I waited several minutes and could not tell how long was left.',
      'Waiting for a job to finish blocks other tasks. I would like to leave and return later.',
    ],
    cue: /\b(?:slow\w*|latency|lag\w*|wait\w*|forever|timed out|minutes? to|loading|progress bar|delays?)\b/i,
    title: 'Make waiting easier to recover from',
    hypothesis: 'Showing real progress and a safe way back may reduce abandoned jobs.',
    test: 'Compare the current wait with a resumable task list and verified status updates. Keep actual processing time similar.',
    metric: 'Share of submitted jobs retrieved within 24 hours',
    guardrail: 'Median completion time, failed jobs and duplicate submissions',
  },
  {
    theme: 'Reliability',
    anchors: [
      'It keeps crashing. I lost my work after an error and had to start over.',
      'The app freezes or shuts down, gets stuck and will not open again.',
    ],
    cue: /\b(?:crash\w*|freeze\w*|froze|frozen|corrupt\w*|lost my|broken|glitch\w*|errors?|restart\w*|data loss|stopped working|bugs?)\b/i,
    title: 'Recover the last successful step',
    hypothesis: 'Saving progress before a failure may reduce repeated work.',
    test: 'Reproduce the reported interruption using test data. Compare a clean restart with resuming from the last successful step.',
    metric: 'Share of interrupted tasks recovered without re-entry',
    guardrail: 'Data loss, duplicate submissions and restored stale content',
  },
  {
    theme: 'Privacy & permissions',
    anchors: [
      'I worry about my privacy and do not want strangers seeing personal data.',
      'I want to control who can see, share, retain or delete my information.',
      'The app asks for permissions it should not need.',
    ],
    cue: /\b(?:private|privacy|permissions?|consent|personal data|sensitive|shared publicly|data deletion|confidential|access to my)\b/i,
    title: 'Show who can access shared information',
    hypothesis: 'Explaining visibility before sharing could reduce accidental disclosure.',
    test: 'Use fictional records and compare the existing screen with a preview of exactly who will see each field. Ask participants to restrict one field.',
    metric: 'Share who correctly predict visibility and set the intended permissions',
    guardrail: 'Any unintended access or confusion about deletion',
  },
  {
    theme: 'Account access',
    anchors: [
      'I am locked out. The login verification code never arrives.',
      'Signing in failed and the password reset link expired.',
    ],
    cue: /\b(?:login|log in|sign[ -]?in|locked out|verification code|password|two.factor|authentication|otp)\b/i,
    title: 'Help people recover account access',
    hypothesis: 'Clear recovery choices after a failed sign-in may prevent lockouts.',
    test: 'Compare recovery paths with test accounts and an expired code. Show the next available action and preserve the original destination.',
    metric: 'Share of eligible accounts recovered without contacting support',
    guardrail: 'Unauthorized access and repeated lockouts',
  },
  {
    theme: 'Getting started',
    anchors: [
      'I am confused by the menus. I could not figure out where to start.',
      'The setup and onboarding steps were too complicated for a first-time user.',
      'A simple example would show me what to do next.',
    ],
    cue: /\b(?:onboard\w*|beginners?|first time|learning curve|confus\w*|setup|navigation|intuitive|tutorial|complicated|instructions?|get started)\b/i,
    title: 'Simplify the first task',
    hypothesis: 'A worked example may help new users finish a first task independently.',
    test: 'Give newcomers the same task. Compare the current entry point with one editable example and an explicit next step.',
    metric: 'Share of new users completing the first task without help',
    guardrail: 'Time to first result and ability to start from scratch',
  },
  {
    theme: 'Customer support',
    anchors: [
      'I contacted customer service but nobody replied to my support ticket.',
      'Help was quick and the agent resolved my problem.',
    ],
    cue: /\b(?:customer service|support (?:team|chat|ticket|agent)|help desk|no response|never replied|contacted support)\b/i,
    title: 'Make the next support step clear',
    hypothesis: 'Showing case ownership and the next response window may reduce repeat requests.',
    test: 'Compare the current confirmation with a case status view showing the next step and a route to a person.',
    metric: 'Share of cases resolved without a duplicate request',
    guardrail: 'Time to resolution and unresolved cases',
  },
  {
    theme: 'Team coordination',
    anchors: [
      'My teammates could not collaborate on a shared project.',
      'The whole group needs to know who is responsible for the next task.',
    ],
    cue: /\b(?:teammates?|collaborat\w*|shared workspace|handoff|group organizer|assign\w*|team member\w*)\b/i,
    title: 'Make handoffs visible to the team',
    hypothesis: 'Explicit ownership may prevent work falling between collaborators.',
    test: 'Compare two-person tasks with and without a named owner and status for each handoff. Use fictional work only.',
    metric: 'Share of handoffs completed by the correct person on time',
    guardrail: 'Incorrect invitations and cross-account disclosure',
  },
]
