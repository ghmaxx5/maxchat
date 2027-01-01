# MaxChat push sender

Wakes a phone through Google push when a message or call is waiting. It sends no message text and no names.

- Runs in Google Apps Script, project "MaxChat push", in the Google account that owns the Firebase project.
- `Code.gs` is the readable source; `appsscript.json` lists its permissions.
- The app calls the address in `src/js/push.js`. It must be the deployment whose ID starts right.

## Changing it

1. Change `Code.gs` here and paste it into the project.
2. Run `check` in the editor. It should print `[null,{"ok":true,"none":true},{"ok":true}]`.
3. Deploy > Manage deployments > the right one > pencil > New version > Deploy. The address stays the same.

Making a new deployment instead gives a new address, and installed apps would not use it.

## Limits

A normal Google account allows about 20,000 outside requests a day, and each wake-up uses a few. For more, move the same logic to Firebase Cloud Functions (needs the Blaze plan).
