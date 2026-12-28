# Mascot and activity

The blue face represents goolux. Each task gets its own state from [the common specification](../../src/xnloom/loomi.json).
The web and desktop [state machine](../../ui/src/loomi/machine.ts) and the [terminal](../../tui/src/loomi.rs)
share [event sequences](../../tests/loomi_cases.json). Keep the existing configuration keys for upgrades.

| Visual | Trigger | Motion and meaning |
|---|---|---|
| idle | No active task, or cancelled | Gentle float and occasional blink |
| thinking | Routing, context, model call, reasoning or composing a reply | Eyes look up, cursor on interactive wordmark |
| working | Tool, helper, check or recovery | Gentle rocking, cursor on interactive wordmark |
| waiting | Pending approval | Amber edge and the request to review |
| error | Task failed, partial or interrupted | Red edge and reason alongside the result |
| learning | A session or background worker reports learning | Slow gaze movement |
| completed | Completed task | Smile and one hop, then idle after 1.8 seconds |

A failed check stays in the step history while recovery can be active. A task waiting for several approvals stays
waiting until all have been answered. Preserve technical status and explain approval or failure with text.
The interface shares a 9.6 second cycle, with 4.8 seconds for one float. Hidden and offscreen figures pause.
The [guide](../../docs/guide.md#mascot) explains reduced motion, visibility and size settings.

The approved SVG sets are [animated](../states), [still](../still) and [micro](../micro).
Each [terminal](terminal) size stores fixed-width Unicode, monochrome and ASCII frames, colours and durations.
The TUI embeds all three sizes. The CLI wheel carries micro and compact frames only.
See [rebuilding the artwork](../README.md#rebuild).
