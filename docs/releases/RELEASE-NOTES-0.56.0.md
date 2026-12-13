# 0.56.0

## The inbox can honour a deletion request, and can put a message away

The privacy policy says a message stays until the person asks for it to be deleted. Until now the panel had no way to
delete one, so that sentence had no mechanism behind it.

### What it adds

- **حذف** on every message in «الرسائل والطلبات». Deleting is irreversible, so it asks for a reason and for the
  tracking number to be typed, exactly like deleting a facility or a booking. The audit log records that the message
  was deleted, with its reference, kind and previous status, and deliberately carries no name, no phone and no words:
  recording a deletion must not keep what the person asked to have removed.
- **أرشفها**: a message he is done with but does not want to delete moves to `ARCHIVED`, out of the default «جديد»
  list, still readable, and «رجّعها للوارد» brings it back. «اقفلها» and «سبام» are unchanged.
- `DELETE /platform-admin/manage/inbox/{id}` with `{ confirmReference, reason }`; the tracking number has to match or
  nothing is deleted and the answer is 400.
- `ARCHIVED` joins the inbox statuses, so the filter and the counts show it like any other state.

No retention period and no scheduled deletion job were added. The policy says a message stays until the person asks,
and a clock that deletes messages on its own would make that sentence false.

### Tests

Five API integration cases: a wrong tracking number deletes nothing; the right one deletes the row and writes an audit
row whose metadata carries the reference and none of the content; archiving keeps the message and moves it; an anonymous
caller cannot delete; a message that is not there is a clean 404. Two web cases: the archive button sends `ARCHIVED`, and
deleting sends nothing until the reason and the typed reference are both there, then sends exactly
`{ confirmReference, reason }`. The existing inbox suite keeps passing, with its "unknown status" case moved to a status
the inbox really does not have.
