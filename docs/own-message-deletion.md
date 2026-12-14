# Own-message deletion in Youtify dev

The Room, DM, and group chat show **Delete message** on the signed-in author's messages once the database enables the feature. Deleting removes the text, media and reactions and leaves a small notice at the same key. This gives reply links and older clients a valid message position to display.

The replacement rules remove the parent-wide read and write grants that previously overrode the chat ownership rules. Individual messages require the linked sender's Firebase Auth account, and private conversations also require participation. Existing room moderation and whole-group deletion retain their separate permissions.

## Deploy to an existing database

1. Export the current rules and make a restricted backup of the database. Compare any project-specific paths with the checked-in rules before publishing.
2. Audit the legacy identity records against Firebase Authentication and trusted account records. The previous rules left database identity mappings writable. Verify each existing chat ID to Firebase Auth UID binding in **accountLinks** and write the matching reverse mapping in **authMap**. Do not copy an unverified mapping into the new ruleset. Preserve verified legacy chat IDs so existing conversations still resolve.
3. Set **youtify/security/admins/FIREBASE_AUTH_UID** to the boolean **true** through the Firebase console for each verified administrator. Use their Firebase Authentication UID. This preserves the admin room and announcements tools after publishing. Existing local chat IDs still determine which accounts see the in-app admin controls.
4. Publish **database.rules.json** in the Realtime Database Rules tab, or deploy from the repository with the Firebase CLI using **firebase deploy --only database --project youtify-server-2**. Use a signed-in project administrator account.
5. Once the rules are live, set **youtify/features/ownMessageDeletion** to the boolean **true** in the Data tab. Reload Youtify dev. Setting it to **false** hides the new control and prevents writes that create deletion notices.

New registrations use their Firebase Authentication UID as the chat ID. Existing accounts retain their verified legacy chat IDs and can refresh their reverse link on sign-in.

Verify using two accounts. Each should still be able to send, edit their own messages and react in conversations they can access. The delete control should appear only on their own messages. Admin credentials should be reserved for testing the separate moderation controls.

## Run the rules test

Start the Firebase Realtime Database emulator on loopback port 9000. Then run **node tests/firebase-message-rules.cjs**. The test uses an isolated, generated demo namespace and exercises owner and non-owner writes to the room, a DM, and a group.
