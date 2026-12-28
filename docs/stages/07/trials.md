# Stage 7: what was measured

## Part 7C: approval of documents

Tried on 2026-12-28 by the design session with the platform `0.0.0-next-20261227041111`, in one process, on the app of commit `773b150` with
three fields more on the purchase order (*approval*, *asked at*, *asked of*) and one flow: started when *asked at* changes, one approval step
whose approvers are the people in *asked of*. The flow was started by a save of Purchasing, not by an action.

| Tried | Answer |
|---|---|
| *Asked at* and two people are saved | one request with these two and Purchasing as who asked; *approval* is *pending* |
| Purchasing then changes a line, adds one, or changes the note | 409 `RECORD_LOCKED`, all three |
| Purchasing approves it | 403, not one of those who were asked |
| One of the two approves | *approved*; lines can be changed again, and Confirm goes through |
| *Confirm* is pressed while it is *pending* | **it goes through**: the lock does not hold for the app's own actions, so they have to ask |
| One of the two rejects | *rejected*; lines can be changed again |
| Purchasing recalls it, then asks again | *recalled*, then a second request, *pending* |
| The draft is deleted while it is *pending* | deleted |

A second session, which analysed the design, tried these on a small app of its own with the same flow, on the same day and version, in one
process:

| Tried | Answer |
|---|---|
| An action writes *asked at* in its transaction | the flow starts; the person who pressed is who asked; *pending* can be read right after |
| An action writes the document and a line while it is *pending* | goes through |
| A second action writes other contents as what is asked for while a request is open | goes through, still one request; its approval then stands for the later contents. So the write is conditional |
| Whoever asked, a colleague, an administrator of the organization take the request back | yes, no (404), yes |
| Somebody who was asked has the writer of the document as substitute, or hands the request on to them | the writer can approve |
| The same with whoever asked | the substitute is passed over and the administrators are asked; handing on is refused |
| A person writes the new fields over the API | the values are dropped |

At its second reading the same session tried:

| Tried | Answer |
|---|---|
| The kept versions as fields that nobody may read | the asking button is gone for everybody (404). So they are hidden, not forbidden |
| A line saved in the same instant as the press | accepted, 2 of 2, and the document waited with other contents than were asked for; 4 ms or more later refused, 22 of 22. The request opens 15 to 45 ms after the write |
| *Asked at* written back to its earlier value | starts the flow again |
| The flow without `runAs: 'system'` | *approved* is written, the copy into *what was approved* is not, and no error is shown |
| A rejection without words | refused, 400 |
| A reader who neither asked nor was asked | sees no request without `enable.approvalsVisibleToReaders` |
