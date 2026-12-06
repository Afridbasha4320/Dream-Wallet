# Travel Tracker Mode (founder spec, 2026-12-06, verbatim summary of the pasted brief)

Optional per-group extension of the existing Family Group. OFF by default; only the group admin toggles it in Group Settings. Must NOT change anything for groups with it OFF (chat, expenses, edit/delete, members, permissions, notifications, Firebase).

1. Toggle "Travel Tracker Mode" in Group Settings (admin only, per group, default OFF). No separate group or expense system.
2. Preserve every existing feature; isolated optional extension; never modify/duplicate existing financial records.
3. Daily travel expenses via the EXISTING Add Expense form: user picks the actual expense date (past dates allowed); amount, category, date, notes. On add: structured activity in the group chat (member name, expense date, amount, details) + cumulative travel total updates. Keep createdAt and expense date separate.
4. Weekly periods Monday-Sunday; auto weekly total; weekly summary in chat with daily breakdown + total; older weeks viewable.
5. "Payment Done" (big button in weekly summary) only for the designated payer ("Sir") / authorised payer. No amount entry. Confirm dialog: "Have you completed this week's travel expense payment?" After confirm: mark whole week Paid, record who + timestamp, chat activity, notify claimant, close the cycle, start a fresh cycle. Full amount only, no partial payments; never Paid before confirm; unconfirmed stays Pending; never erase old weeks; late/backdated expenses must not silently change a paid week (admin-controlled correction); prevent duplicate confirmations.
6. Reuse existing notifications (FCM tokens, users/{uid}/notifications, Notifications page, prefs). Events: A expense added (member, amount, date) to relevant members; B weekly summary ready to payer (total + date range); C payment confirmed to claimant ("Your travel reimbursement of ₹1,250 has been marked as paid."); D pending reminder to payer after week end, no repeats; E new cycle (if useful). Deep link to the group / weekly summary; idempotent event ids; only authorised members.
7. Chat: structured activity cards for expense added, weekly summary, payment done, new cycle. Ordinary messages unchanged.
8. Test: toggle on/off, multiple dates, historical dates, weekly totals, Payment Done, duplicate prevention, notification delivery + deep links, paid-week history, multiple groups with different toggles, existing groups unaffected.

Acceptance: admin enables -> adds Sir -> user records daily expenses -> they appear in chat -> weekly total -> Sir notified, sees amount -> Payment Done -> week Paid + user notified -> new cycle starts.
