const adminAccountDiagnostics = {
  adminDiagAccountHeadingAccess: 'Account and access',
  adminDiagAccountAccessDescription:
    'Who this session is and what it is entitled to. No e-mail address, account id, session id, device id or IP address is collected here or anywhere else in this section — an identifier is not a diagnosis, and this is the one section of the pane where the subject is a person.',
  adminDiagAccountHeadingSpace: 'Space',
  adminDiagAccountSpaceDescription:
    'How much this ACCOUNT is storing and what room it has — the item payload, the uploaded files, and the total of the two — plus the browser’s own usage on this machine, which is a different number with a different failure: the server-side allowance refuses uploads, the local one evicts the local database. Every row here is a measurement; the verdict about whether an upload will succeed is one row, in the requirements block below.',
  adminDiagAccountHeadingRequirements: 'General requirements to be working',
  adminDiagAccountRequirementsDescription:
    'What must be true for THIS user, on THIS machine, right now — and for each row, what breaks when it is false. A row that cannot name a consequence does not belong here, which is why the deployment’s own preconditions are not repeated: those are the Environment and WebSocket sections’, and an operator cannot act on them from an account screen.',

  adminDiagAccountSignedIn: 'Signed in',
  adminDiagAccountSignedInNote:
    'A LOCAL fact: this client holds a session object. It is deliberately not the same row as "a session the server accepts" in the requirements block below, because a session can be held locally and rejected on every request — which is exactly what a 401 means and what this row cannot see.',
  adminDiagAccountFirstParty: 'First-party server',
  adminDiagAccountFirstPartyNote:
    'Whether this account is signed into a first-party Standard Notes server. Context rather than a verdict: on anything else the subscription and file-allowance rows below cannot be read at all, so "no" here EXPLAINS blank quota rows instead of being a fault in its own right.',
  adminDiagAccountClientAdmin: 'Admin role, as this client sees it',
  adminDiagAccountClientAdminNote:
    'Capped in BOTH directions on purpose, and the clearest example in this section of why. The client’s list and the session’s server-side claims can disagree each way — a role granted after this session was issued is absent from the session, and a role cached here can have been revoked — so neither reading establishes the other. The row below is the one that actually asks the server.',
  adminDiagAccountServerAdmin: 'Admin role, as the server answered',
  adminDiagAccountServerAdminNote:
    'The server’s own answer, taken from this pane’s own request rather than from a probe invented for the row. A 403 is conclusive: the request authenticated and was then refused on the role. A 401 is NOT evidence about the role at all — the cross-service-token middleware runs before the role check, so the check never happened — and this row reports that as undetermined rather than as a refusal. Confusing the two is the single most common dead end in this area.',
  adminDiagAccountRolesHeld: 'Roles held by this account',
  adminDiagAccountRolesHeldNote:
    'Not a failed read: nothing in this client can produce the list. The client exposes only `hasRole()` for one name at a time, so a list built here could hold this build’s own four names and could never report a fifth the server knows about — and reporting an unrecognised role as a count is the one job the list has. Four per-role rows and a count of roles outside this build’s taxonomy appear here the moment a surface supplies the names. The row above — the admin role as the server itself answered — is unaffected and is the one that carries a verdict.',
  adminDiagAccountRoleAdmin: 'Role: Admin user',
  adminDiagAccountRoleAdminNote:
    'The role every endpoint behind this pane is gated on. Without it the admin endpoints answer 403 and most of this pane has nothing to show; it changes nothing about whether notes sync.',
  adminDiagAccountRolePro: 'Role: Full user',
  adminDiagAccountRoleProNote:
    'Access to all user features, including notes, files, shared vaults, and built-in editors.',
  adminDiagAccountRoleCore: 'Role: Core user',
  adminDiagAccountRoleCoreNote: 'A standard account. The ordinary role for a user who was never given another.',
  adminDiagAccountRoleVaults: 'Role: Vaults user',
  adminDiagAccountRoleVaultsNote:
    'Shared vaults and collaboration. Whether collaboration actually works for this account additionally needs the per-account switch below, which no server reports to a client yet.',
  adminDiagAccountUnrecognisedRoles: 'Roles outside this build’s taxonomy',
  adminDiagAccountUnrecognisedRolesNote:
    'Counted, never printed. A role name is a closed enum only while it is one of the four above; anything else is a server-supplied string of unknown content, and this section is the one place in the pane where such a string could be an identifier. A newer server’s legitimate new role therefore shows up here as a number rather than disappearing.',
  adminDiagAccountSubscription: 'Subscription',
  adminDiagAccountSubscriptionNote:
    'A STATE, never an identifier. "included by this deployment" is the ordinary state of a self-hosted account on the default entitlement: the server stores no subscription record and entitles the account to the plan anyway, so there is nothing to renew and nothing to expire. "none" is not a fault: this fork is single-tier and entitles every feature, so no subscription is the ordinary state of a self-hosted account and the only thing it changes is the file allowance. "ended" is reported as degraded because it is the state in which a previously granted allowance can have gone away under this account’s feet.',
  adminDiagAccountSubscriptionPlan: 'Subscription plan',
  adminDiagAccountSubscriptionPlanNote:
    'Admitted against the three plans this build knows and collapsed to a constant otherwise, so a plan field carrying anything else — including an identifier — is refused rather than printed. The subscription’s own id is never collected by this section at all.',
  adminDiagAccountSubscriptionEnds: 'Time until the subscription ends',
  adminDiagAccountSubscriptionEndsNote:
    'How long is left, not when it ends. A duration answers the question; an expiry instant would additionally pin this account to a purchase date in a report written to be pasted in public.',

  adminDiagAccountFileAllowanceUsed: 'Server file allowance used',
  adminDiagAccountFileAllowanceUsedNote:
    'The share of this account’s uploaded-file allowance in use, as a bucket. A bucket rather than a figure because the bucket answers the question — is an upload about to be refused — and the exact size of one person’s files is not something a pasted report should carry.',
  adminDiagAccountFileAllowance: 'Server file allowance, whole MB',
  adminDiagAccountFileAllowanceNote:
    'The EFFECTIVE allowance — what the files server would actually enforce on the next upload, which is not the same thing as what is stored. An absent FILE_UPLOAD_BYTES_LIMIT row was never an absent allowance: the token minter falls back to the plan default, and to unlimited where there is no live subscription, so a server that reported nothing here was withholding a figure it was about to apply. Rounded down, so 0 means under one megabyte rather than unset. -1 is the ONLY value the files server treats as unlimited and is printed as such; 0 is an allowance of nothing and refuses every upload, which is a different answer from no limit and is never merged with it. Where the figure came from is the next row, and it matters: the same number can be a decision somebody made or a default nobody has looked at.',
  adminDiagAccountAllowanceOrigin: 'Where the file allowance comes from',
  adminDiagAccountAllowanceOriginNote:
    'Whether the allowance above is a per-account setting, the subscription plan’s default, or the unlimited fallback for an account with no live subscription. A closed server enum, admitted rather than printed. It is reported because the figure alone cannot be audited: "set for this account" is a decision with an author, "the plan default" is a ceiling nobody chose, and only the first can be raised from Admin → Users without changing the plan. "not reported" here means the server does not send provenance — every build before the effective-allowance answer — and not that the allowance is unset.',
  adminDiagAccountFileBytes: 'Server file bytes used, whole MB',
  adminDiagAccountFileBytesNote:
    'Uploaded file bytes for this account, rounded down to whole megabytes. Note content is not counted here, which is why a large vault with no attachments reads 0.',
  adminDiagAccountItemBytes: 'Server item bytes used, whole MB',
  adminDiagAccountItemBytesNote:
    'The NOTES. Every synced item this account owns — notes, tags, editor state, keys — summed from the stored payload size of each one, rounded down to whole megabytes. For most accounts this is the larger half of their storage and the row above it is the smaller, which is why a pane that reported only uploaded files answered "0 MB" to an operator holding a full vault. Derived on the server from the item table itself rather than from any running total, so there is no counter to drift: a note that is created, edited or deleted changes the figure because the figure is recomputed from the items, and a deleted item is excluded twice over — its recorded size is zeroed on deletion AND deleted items are outside the sum. NOT counted here: revisions (note history lives in a different service with its own pruning) and uploaded files (the row above). 0 means under one megabyte, and an empty row is never a zero — the next row says which kind of empty it was.',
  adminDiagAccountItemUsageRead: 'Item usage read',
  adminDiagAccountItemUsageReadNote:
    'What happened when this client asked the server for the figure above, as a closed set. It is the row that keeps an empty item total honest: "not answered by this server build" is a deployment that predates the endpoint and will report the moment it is upgraded, "the read did not arrive" is a symptom worth chasing, and "not read by this caller" is a gap in this panel and not in the deployment. None of them is a zero, and none of them means the account is storing nothing.',
  adminDiagAccountItemCompleteness: 'Item byte total completeness',
  adminDiagAccountItemCompletenessNote:
    'Whether the item figure covers every item this account holds. The stored size column is nullable — it was added by a migration over a table that already had rows — so an account can hold items whose size was never recorded, and a sum that silently skipped them would be a FLOOR printed as a total. A BOOLEAN rather than a count of unmeasured items, because how many items one person keeps is a fact about that person and the diagnosis needs only whether the figure is whole. The server heals this itself: there is an admin recalculation that rewrites the missing sizes from the items.',
  adminDiagAccountTotalStorage: 'Total account storage, whole MB',
  adminDiagAccountTotalStorageNote:
    'Everything this ACCOUNT is storing on this server: the item payload plus the uploaded files, rounded down to whole megabytes. This is the one figure the Space block exists to answer and it is composed here rather than on the server, because its two halves are held by two different services and either can be missing while the other is perfect. Absent whenever the ITEM half is — a "total" that quietly contained only attachments would read as an answer and be wrong by most of the account. What it contains is the next row, and that row is not optional reading.',
  adminDiagAccountTotalCoverage: 'What the total counts',
  adminDiagAccountTotalCoverageNote:
    'Which halves went into the total above, as a closed set. "items and files" is the complete answer. "items and no files" means the account holds no file at all, so the file half contributes nothing and the total is still complete — that is read from the file census and from a server that ANSWERED carrying no usage figure, never from a file read that merely failed. "items only" means the file total is NOT established and the figure is a floor; the file rows above say why, and nothing short of fixing that makes the total whole.',
  adminDiagAccountLocalUsage: 'Local usage, whole MB',
  adminDiagAccountLocalUsageNote:
    'What the BROWSER is storing for this origin on this machine, from the same storage estimate the Browser section reports a quota share from. A different number from the server total above and not comparable with it: it is one device’s cache of a vault that may be larger, it includes anything else this origin has written, and the browser rounds it for privacy. It is here because it is the only figure the user’s own soft cap below is about.',
  adminDiagAccountSoftCap: 'Local usage soft cap',
  adminDiagAccountSoftCapNote:
    'The user’s OWN advisory cap on local storage (Preferences → Storage), where 0 means unlimited. It is not a quota and the browser does not know about it. The origin’s real quota and the eviction risk that comes with it are the Browser section’s, and are not restated here.',
  adminDiagAccountSoftCapComparison: 'Local usage against the soft cap',
  adminDiagAccountSoftCapComparisonNote:
    'ADVISORY, and informational even when it reads over: this cap NEVER blocks a save or a sync. It exists so a user who set a budget hears about it, and a row that gave it a tone would read as a fault and send someone looking for a failure that cannot happen. THREE answers, not two: a cap of zero is this preference’s default and means there is no cap, which is established by the cap alone and is said rather than left blank — that emptiness was the commonest reading on every deployment and it invited a hunt for a read that had not failed. "not reported" is now reserved for the one honest absence, a cap that IS set beside a local usage this browser would not report.',
  adminDiagAccountFileCensus: 'Uploaded files in this account',
  adminDiagAccountFileCensusNote:
    'A STATE, never a count, and read from this client’s own synced items rather than from any request. It is here because it is the EVIDENCE for the verdict on an absent usage figure: with no file in the account there is nothing for the server to have a figure about, and with files present a missing figure means the upload bookkeeping was lost. "not loaded" is its own answer on purpose — an item collection answers an empty list both for "none" and for "not read yet", and reading the second as the first is how a pane invents a fact. One known gap: the count is taken over DECRYPTED items, so a file whose key is missing is not counted and such an account reads "none" here.',

  adminDiagAccountSessionAccepted: 'A session the server accepts',
  adminDiagAccountSessionAcceptedNote:
    'Not the same row as "Signed in" above, and the difference is the whole point: that one says this client HOLDS a session, this one says the server took it. A 401 proves it did not, and proves nothing about the role. A 403 proves it DID — the request authenticated and was then refused on authorization — so this row reads healthy on the same status the role row reads broken on. What breaks when this fails: every request, including every other section of this pane. One mechanism worth knowing here: an admin request can travel over the websocket API_RPC lane, whose session credential is captured once when the socket ticket is minted and never refreshed, so a session renewed since the socket connected can be refused there while plain HTTP still succeeds. The lane itself is the WebSocket section’s subject.',
  adminDiagAccountUploadRoom: 'Room for a file upload',
  adminDiagAccountUploadRoomNote:
    'The one verdict about the figures in the Space block above. What breaks when this fails: the files server refuses new uploads for this account, with existing files still readable and note syncing entirely unaffected — so the symptom is attachments failing and nothing else, which is why it is so often chased on the transport first. An allowance of nothing ("no allowance granted") refuses every upload and is reported as broken rather than as an absent limit. AN UNREPORTED LIMIT IS STILL NOT AN ABSENT ALLOWANCE, and that is now answered rather than merely warned about: the server derives the EFFECTIVE allowance the token minter would apply — the plan default, or unlimited where there is no live subscription — so this row resolves on a deployment that has never written a limit setting, which used to be every one of them. It stays undetermined where the USAGE total is missing, because headroom cannot be derived from a ceiling alone, and where the server is too old to send an allowance at all; the Space block above says which of those it was. Nothing short of attempting an upload establishes the headroom in either state, and this row does not pretend otherwise.',
  adminDiagAccountLiveSync: 'Live sync for this account',
  adminDiagAccountLiveSyncNote:
    'The per-account Live sync switch (LIVE_SYNC_ENABLED), which an administrator can turn off for ONE account on a deployment that is otherwise perfect. Read from the admin feature-flags endpoint for the requesting session, as the EFFECTIVE value: the endpoint reports an unset flag as null and the server treats that as enabled, so an unset flag reads "enabled" here because that is what the server will do. The endpoint is admin-gated, so a non-admin session cannot read it and the row says so rather than claiming a fault; the fallback evidence then is the transport being refused with the LIVE_SYNC_DISABLED code, which is conclusive when it happens and silent when it does not. What breaks while it is off: note syncing for this account stays on HTTP. Invites, API RPC, collaboration and files are unaffected, which is what makes it so easy to misread as a broken deployment.',
  adminDiagAccountCollaboration: 'Collaboration permitted for this account',
  adminDiagAccountCollaborationNote:
    'The per-account COLLABORATION_ENABLED switch, read from the admin feature-flags endpoint for the requesting session. What breaks while it is off: shared vaults and collaborative editing are refused for this account alone. It is a DIFFERENT fact from the client-side entitlement row below — one is the server permitting it, the other is this client offering it — and either alone is enough to make collaboration not work. The value is EFFECTIVE rather than raw: the endpoint reports an unset flag as null and the server treats that as enabled, so an unset flag reads "enabled" here because that is what the server will do. Empty means the read did not happen or did not land, and the wording says which — most often that the endpoint is admin-gated and this session is not an admin, which is not a fault.',
  adminDiagAccountSharedVaults: 'Shared vaults offered by this client',
  adminDiagAccountSharedVaultsNote:
    'The gate THIS CLIENT applies before it offers shared vaults at all, read directly. Informational on purpose: on this single-tier fork a great many perfectly healthy accounts are not entitled, and a tone here would raise an alarm for all of them. What it costs when it reads "not entitled": the shared-vault and collaboration surfaces are not offered in this client, whatever the deployment permits.',
  adminDiagAccountUnconsumable: 'Operations this client cannot consume',
  adminDiagAccountUnconsumableNote:
    'Advertised operations this client build has no handler for, counted and never named — an operation this build does not recognise is outside every closed set it owns, so its name is a string of unknown content. What breaks when this is non-zero: nothing on the server can help, and historically it was worse than one missing feature — an unrecognised operation in a handshake used to drop sync, collaboration, RPC and invites to HTTP together. Which operations were in fact NEGOTIATED is the WebSocket section’s table and is not restated here.',
  adminDiagAccountProtocolVersion: 'Server sync protocol version',
  adminDiagAccountProtocolVersionNote:
    'Context for the row above, and nothing more. A version this client does not expect does not by itself break anything; the count of operations it cannot consume is the fact with a consequence.',

  adminDiagAccountValueSignedIn: 'signed in',
  adminDiagAccountValueSignedOut: 'signed out',
  adminDiagAccountValueBelievedHeld: 'believed held',
  adminDiagAccountValueNotBelievedHeld: 'not believed held',
  adminDiagAccountValueHeld: 'held',
  adminDiagAccountValueNotHeld: 'not held',
  adminDiagAccountValueConfirmed: 'confirmed by the server',
  adminDiagAccountValueRefused403: 'refused by the server (403)',
  adminDiagAccountValueRoleUnauthenticated401: 'not established: the request was not authenticated (401)',
  adminDiagAccountValueRoleNoEndpoint404: 'not established: this build has no admin endpoint (404)',
  adminDiagAccountValueReadFailed: 'not established: the read failed',
  adminDiagAccountValueNeverCompleted: 'not established: the request never completed',
  adminDiagAccountValueAccepted: 'accepted',
  adminDiagAccountValueAcceptedRoleRefused: 'accepted (refused on the role, not on authentication)',
  adminDiagAccountValueRejected401: 'rejected (401)',
  adminDiagAccountValueNoRoute: 'not established: the route does not exist on this build',
  adminDiagAccountValueSubscriptionActive: 'active',
  adminDiagAccountValueSubscriptionIncluded: 'included by this deployment',
  adminDiagAccountValueSubscriptionCancelled: 'cancelled, active until it ends',
  adminDiagAccountValueSubscriptionEnded: 'ended',
  adminDiagAccountValueSubscriptionOffline: 'offline subscription only',
  adminDiagAccountValueAlreadyEnded: 'already ended',
  adminDiagAccountValueQuotaUnlimited: 'no limit set',
  adminDiagAccountValueQuotaRoom: 'room available',
  adminDiagAccountValueQuotaNearlyFull: 'nearly full',
  adminDiagAccountValueQuotaExhausted: 'at or over the limit',
  adminDiagAccountValueQuotaNoAllowance: 'no allowance granted',
  adminDiagAccountValueNotReadByCaller: 'not read by this caller',
  adminDiagAccountValueNotAnsweredByBuild: 'not answered by this server build',
  adminDiagAccountValueReadDidNotArrive: 'the read did not arrive',
  adminDiagAccountValueAdminOnly: 'readable only by an admin session',
  adminDiagAccountValueEveryItemMeasured: 'every item measured',
  adminDiagAccountValueSomeItemsUnmeasured: 'some items unmeasured',
  adminDiagAccountValueNoCap: 'no cap',
  adminDiagAccountValueNoCapToExceed: 'no cap to exceed',
  adminDiagAccountValueOverCap: 'over the cap',
  adminDiagAccountValueWithinCap: 'within the cap',
  adminDiagAccountValueLiveSyncRefused: 'disabled (refused on the sync lane)',
  adminDiagAccountValueEntitled: 'entitled',
  adminDiagAccountValueNotEntitled: 'not entitled',

  adminDiagAccountEvidenceCachedRoles: "this client's own cached role list",
  adminDiagAccountEvidenceServerRoles: 'the roles the session carries on the server',
  adminDiagAccountEvidenceRoleNames:
    'Nothing in this client can produce the list of role names, so there is nothing to wait for and nothing failed. The admin role itself is established by the row above, which asks the server.',
  adminDiagAccountEvidenceNoSubscription: 'There is no online subscription for this account.',
  adminDiagAccountEvidenceIncludedPlan:
    'This account’s plan is included by the deployment: the server holds no subscription record for it, so there is no end date to count down to.',

  adminDiagAccountFindingAdminRoleTitle: 'This session does not carry the admin role',
  adminDiagAccountFindingAdminRoleDetail:
    'The admin-gated endpoint answered 403, which happens only after the request has authenticated. So the session is fine and the ROLE is missing from it — most often because the role was granted after this session was issued, and a session keeps the role claims it was created with. This is also why most of this pane is empty: the facts it reports were never returned.',
  adminDiagAccountFindingSpaceReadFailedTitle: 'This account’s space figures were asked for and did not arrive',
  adminDiagAccountFindingSpaceReadFailedDetail:
    'The rows above are empty because the read FAILED, not because this build does not look. No answer arrived at all — a request that never completed, or one the client re-threw — which is a different state from a server that answered carrying no figure, and that one is reported separately. These two numbers are per-account SETTINGS served by the auth service, so a read that will not produce them points at the session or at auth — not at the files service, which neither stores nor serves them. Do not read this as evidence about attachments: a deployment whose file transfers are completely broken reports these figures perfectly, and a deployment that cannot report them may transfer files without trouble. If attachments are the symptom, the files rows in the Database & internal comms section are the place, together with the finding there saying that nothing on that screen establishes an authorized transfer.',
  adminDiagAccountFindingUsageUnrecordedTitle: 'This account has files and the server reports no usage figure for them',
  adminDiagAccountFindingUsageUnrecordedDetail:
    'The read completed and carried nothing, so the request path is fine; what is missing is the bookkeeping. FILE_UPLOAD_BYTES_USED is written by the auth worker on a successful upload, so an account holding files with no figure means those writes did not land — most often a worker that is not consuming its queue. Two facts are measured here and the third is not: that this account holds at least one file, and that the server answered carrying no figure. WHY it is missing — never written, or written and later lost — is not established by anything on this screen. Degraded rather than down: uploads are not refused by a missing figure, and the files themselves are unaffected. What it costs is the quota itself, which cannot be enforced or warned about from a total nobody is keeping.',
  adminDiagAccountFindingNothingToReportTitle: 'There is no file usage to report for this account yet',
  adminDiagAccountFindingNothingToReportDetail:
    'The read completed and the server carried no figure, and this account holds no file — so there is nothing for it to have a figure about. FILE_UPLOAD_BYTES_USED comes into existence on the first successful upload and not before. This is the ordinary state of an account that has never uploaded anything, it is reported here only so the empty rows above are not mistaken for a failed read, and it is not a fault in the deployment, the session or the files lane.',
  adminDiagAccountFindingFigureUnexplainedTitle:
    'The server carried no space figure, and whether that is expected is not established',
  adminDiagAccountFindingFigureUnexplainedDetail:
    'The read completed and carried nothing. Whether that is ordinary depends on whether this account has ever uploaded a file, and this client cannot say: its item collection has not finished loading, so an empty file list means "not read yet" rather than "none". Re-run these diagnostics once the app has finished loading and this resolves itself into one of the two answers. It is left undetermined rather than guessed because guessing the quiet one is how a real loss of upload bookkeeping would be reported as nothing at all.',
  adminDiagAccountFindingAllowanceUnreportedTitle: 'This account’s usage is reported and its allowance is not',
  adminDiagAccountFindingAllowanceUnreportedDetail:
    'The read completed, carried a usage total and carried no allowance. That is a SERVER that does not derive the effective allowance — the per-account FILE_UPLOAD_BYTES_LIMIT row is legitimately absent on most accounts, and a server that reports only the row reports nothing. It is not a fault and nothing is refused by it: the upload-token minter still falls back to the plan default, and to unlimited where there is no live subscription, so uploads go through at a ceiling this client is simply not told. What it costs is the headroom verdict in the requirements block below, which has a usage total and nothing to measure it against and therefore stays undetermined. Nothing short of attempting an upload establishes the headroom in this state.',
  adminDiagAccountFindingSpaceNotReadTitle: 'This caller did not ask for this account’s own space figures',
  adminDiagAccountFindingSpaceNotReadDetail:
    'The rows above are empty because nothing asked, and that is said here rather than left to look like a quiet deployment with nothing stored. It is a gap in the CALLER, not in the deployment, and it is no longer the state the diagnostics tab is in: it reads both figures from the requesting session’s own subscription settings, which carry no account identifier in either direction. A model built without them — a test, or a future caller — reports this instead of a figure it never looked for. Treat the Space rows as unread, never as zero.',
  adminDiagAccountFindingStorageEndpointAbsentTitle:
    'This server build does not report how much this account has stored',
  adminDiagAccountFindingStorageEndpointAbsentDetail:
    'The item-usage request completed and the server answered that it has no such route. That is a DEPLOYMENT OLDER THAN THE FIGURE, not a fault in the one that is running: nothing is broken, nothing is refused, and sync, uploads and every other row on this screen are unaffected. What is missing is the answer to "how much is this account storing", which is most of what a storage report is for — the file rows above cover attachments only, so on this build an account whose storage is entirely notes reads as holding nothing at all. Upgrading the server fills it with no migration and no configuration: the total is computed from the item table on each request rather than from anything that has to be built up first, so the first read after the upgrade is already correct and already covers everything stored before it.',
  adminDiagAccountFindingStorageReadFailedTitle: 'The stored-item total for this account could not be read',
  adminDiagAccountFindingStorageReadFailedDetail:
    'The rows above are empty because the read FAILED, not because this build does not look and not because the server lacks the route — a server that lacks it answers, and that answer is reported separately. No answer arrived at all: a request that never completed, or one this client re-threw. The figure is served by the SYNCING server on the session’s own credentials, so a read that will not produce it points at that service or at the session, and not at the files service, which neither stores nor serves it. Do not read this as evidence about the notes themselves: syncing can be entirely healthy while this one read fails, and a deployment whose syncing is broken has louder symptoms than an empty row here. Treat the total as unread, never as zero.',
  adminDiagAccountFindingStorageNotReadTitle: 'This caller did not ask how much this account has stored',
  adminDiagAccountFindingStorageNotReadDetail:
    'The item rows above are empty because nothing asked, and that is said here rather than left to look like an account with nothing in it. It is a gap in the CALLER, not in the deployment: the diagnostics tab reads the figure from the requesting session’s own items, carrying no account identifier in either direction. A model built without it — a test, or a future caller — reports this instead of a figure it never looked for.',
  adminDiagAccountFindingStoragePartialTitle:
    'The stored-item total is a floor: some of this account’s items carry no recorded size',
  adminDiagAccountFindingStoragePartialDetail:
    'The read completed and produced a figure, and the server also reported that some of this account’s items have no recorded payload size — the column is nullable and was added by a migration over a table that already had rows, so items written before it carry none. Those items are REAL STORAGE that the sum cannot see, so every figure derived from it, including the account total, is a lower bound rather than a measurement. Degraded rather than down: nothing is refused and no data is at risk, and the only thing that is wrong is the number. The server can re-derive the missing sizes from the items themselves — the admin quota recalculation for this account does it — after which this row reads "every item measured" and the total becomes exact.',
  adminDiagAccountFindingSignedOutTitle: 'There is no account session in this client',
  adminDiagAccountFindingSignedOutDetail:
    'Nothing syncs, no file can be reached, and every server-sourced section of this pane is empty because the request was never made. Read the rest of this pane with that in mind: their verdicts describe an absent session, not a broken deployment.',
  adminDiagAccountFindingQuotaExhaustedTitle: 'This account has no room left for file uploads',
  adminDiagAccountFindingQuotaExhaustedDetail:
    'Uploads are refused at the server for this account. Nothing already uploaded is at risk and note syncing is untouched, so the only symptom is that attachments fail — which is routinely diagnosed as a transport fault because every other row on every other screen reads healthy.',
  adminDiagAccountFindingQuotaNearTitle: 'This account is close to its file allowance',
  adminDiagAccountFindingQuotaNearDetail:
    'There is still room, so nothing is failing yet. This finding exists to arrive BEFORE the first refused upload rather than after it, which is the only time the fix is cheap.',
  adminDiagAccountFindingLiveSyncDisabledTitle: 'Live sync is turned off for this account',
  adminDiagAccountFindingLiveSyncDisabledDetail:
    'This is not a misconfiguration and not a fault: an administrator turned this account’s Live sync switch off, so note syncing for this ONE account stays on HTTP while invites, API RPC, collaboration and files keep using the socket. Turn it back on from Admin → Users → Live sync (LIVE_SYNC_ENABLED) for this account; it is a per-account setting and applies immediately, with no restart. No remedy chip is attached on purpose — none of the available efforts describes a per-account switch, and a chip reading "Config + restart" or "Not fixable here" would both be wrong.',
  adminDiagAccountFindingClientGapTitle: 'The server advertises operations this client build cannot consume',
  adminDiagAccountFindingClientGapDetail:
    'The two lists disagree in the direction only a client release can close. The operations themselves are counted rather than named: this build has no handler for them, which means it has no closed set they belong to and no way to vouch for what their names contain.',

  adminDiagAccountRemedySignedOutSummary:
    'There is no account session in this client, so nothing can sync and nothing on this screen that comes from the server can be filled in. Sign in.',
  adminDiagAccountRemedySignedOutStepSignIn:
    'Sign in. Until then every note stays in this browser only, and every server-sourced section of this pane is empty because the request was never made rather than because anything is broken.',
  adminDiagAccountRemedySignedOutStepCookies:
    'If sign-in appears to succeed and this row stays signed out, read the Browser section: blocked cookies make a session impossible to hold, and that failure is silent on both sides.',
  adminDiagAccountRemedySignedOutBecause:
    'This client holds no session for an account, which is a local fact and the one precondition everything else in this pane rests on.',
  adminDiagAccountRemedyAdminRoleSummary:
    'The server authenticated this session and then refused it on the admin role. Grant the role to the account, then sign out and back in — an existing session keeps the roles it was issued with.',
  adminDiagAccountRemedyAdminRoleStepResignIn:
    'Sign out and back in. If the role was granted after this session was issued, that is the whole fix: role claims are stamped into a session when it is created and are not re-read afterwards.',
  adminDiagAccountRemedyAdminRoleStepGrant:
    'If that does not clear it, the account genuinely does not hold the admin role. Grant it from another admin account, then sign out and back in on this one.',
  adminDiagAccountRemedyAdminRoleStepNoConfig:
    'Do not go looking for a configuration problem. The request reached the server, authenticated, and was refused on authorization — which is a fact about this account, not about the deployment.',
  adminDiagAccountRemedyAdminRoleBecause403:
    'The admin-gated endpoint answered 403, which it does only after the request has authenticated and only when the requestor does not hold the admin role.',
  adminDiagAccountRemedyAdminRoleBecause401:
    'A 401 would have meant the opposite and is reported separately, because the role check never runs on one.',
  adminDiagAccountRemedySpaceReadFailedSummary:
    'No answer arrived for this account’s file figures. These two numbers are per-account settings served by the AUTH service, so a read that will not produce them points at that service or at this session — not at the files service, which neither stores nor serves them.',
  adminDiagAccountRemedySpaceReadFailedStepBackend:
    'Read the Database & internal comms section. An auth service that is not answering, or whose own database is not, reports there and is the same far end this read could not reach.',
  adminDiagAccountRemedySpaceReadFailedStepSession:
    'Check this session. The Account and access block above reports whether it is signed in and whether the server accepted it; a session the server will not accept cannot read its own settings either.',
  adminDiagAccountRemedySpaceReadFailedStepFiles:
    'Do not go looking at the files lane on account of this. A deployment whose transfers are completely broken reports these figures perfectly, and one that cannot report them may transfer files without trouble.',
  adminDiagAccountRemedySpaceReadFailedStepReread:
    'Treat the Space rows as unread, never as zero. Re-read this pane after repairing whichever of the two it was.',
  adminDiagAccountRemedySpaceReadFailedBecause:
    'The read was attempted and no answer arrived — a request that never completed, or one this client re-threw. A server that answers carrying no figure is a different state and is reported separately.',
  adminDiagAccountRemedyUsageUnrecordedSummary:
    'The request path is fine and the bookkeeping is missing. FILE_UPLOAD_BYTES_USED is written by the auth worker on a successful upload, so an account holding files with no figure means those writes did not land — most often a worker that is not consuming its queue.',
  adminDiagAccountRemedyUsageUnrecordedStepQueue:
    'Check the event queue first. The Database & internal comms section reports whether the in-process gateway is consuming the same queue the workers read; where it is, each message goes to one of them and roughly four in five pushes and bookkeeping writes are lost to the wrong consumer.',
  adminDiagAccountRemedyUsageUnrecordedStepWorker:
    'Confirm the auth worker is running and consuming. A worker that is up but not consuming looks identical from here to one that is down.',
  adminDiagAccountRemedyUsageUnrecordedStepRecalculate:
    'Recalculate this account’s usage from Admin → Users once the writes are landing again. The figure is a running total, so a gap in it does not fill itself.',
  adminDiagAccountRemedyUsageUnrecordedStepUploads:
    'Expect uploads to keep working throughout. A missing figure refuses nothing; what is lost is the quota, which cannot be enforced or warned about from a total nobody is keeping.',
  adminDiagAccountRemedyUsageUnrecordedBecauseMeasured:
    'Two facts are measured: this account holds at least one file, and the server answered carrying no usage figure.',
  adminDiagAccountRemedyUsageUnrecordedBecauseCause:
    'WHY it is missing — never written, or written and later lost — is not established by anything on this screen, which is why the steps above start by checking the commonest cause rather than asserting it.',
  adminDiagAccountRemedyNothingToReportSummary:
    'Nothing to do. This account has never uploaded a file, so there is no usage figure for it to have — FILE_UPLOAD_BYTES_USED comes into existence on the first successful upload and not before.',
  adminDiagAccountRemedyNothingToReportBecauseRead:
    'The read completed, the server carried no figure, and this client’s own item collection reports no file item for this account.',
  adminDiagAccountRemedyNothingToReportBecauseNotFault:
    'It is reported at all only so the empty rows above are not mistaken for a failed read. It is not a fault in the deployment, the session or the files lane.',
  adminDiagAccountRemedyFigureUnexplainedSummary:
    'Re-read this pane once the app has finished loading. Whether an absent figure is ordinary depends on whether this account has ever uploaded a file, and this client cannot say yet: its item collection is still loading, so an empty file list means "not read" rather than "none".',
  adminDiagAccountRemedyFigureUnexplainedStepWait:
    'Wait for the app to finish its cold load, then press Refresh on this pane. This resolves itself into one of the two answers with no action at all.',
  adminDiagAccountRemedyFigureUnexplainedStepNoChange:
    'Do not change anything on the strength of this row. It is left undetermined rather than guessed because guessing the quiet one is how a real loss of upload bookkeeping would be reported as nothing.',
  adminDiagAccountRemedyFigureUnexplainedBecause:
    'The read completed and carried no figure, and the file census reported "not loaded" rather than present or none.',
  adminDiagAccountRemedyAllowanceUnreportedSummary:
    'This server does not derive the EFFECTIVE file allowance, so there is no ceiling to measure the usage total against. A newer server answers it; nothing on this one does, and nothing is refused by it.',
  adminDiagAccountRemedyAllowanceUnreportedStepUpgrade:
    'Deploy a server build that derives the effective allowance. The per-account FILE_UPLOAD_BYTES_LIMIT row is legitimately absent on most accounts, and a server that reports only the row reports nothing.',
  adminDiagAccountRemedyAllowanceUnreportedStepNoLimit:
    'Do not set a per-account limit to make this row fill in. That changes the policy for this account rather than fixing the reading, and the upload-token minter is already applying the plan default — or unlimited where there is no live subscription.',
  adminDiagAccountRemedyAllowanceUnreportedStepHeadroom:
    'Until then, the headroom verdict in the requirements block stays undetermined. Nothing short of attempting an upload establishes it in this state.',
  adminDiagAccountRemedyAllowanceUnreportedBecause:
    'The read completed, carried a usage total and carried no allowance, which is a server that does not derive the effective figure rather than an account with no allowance.',
  adminDiagAccountRemedySpaceNotReadSummary:
    'Nothing asked for these figures. That is a gap in the CALLER, not in the deployment — and not the state the diagnostics tab is in, which reads both from the requesting session’s own subscription settings.',
  adminDiagAccountRemedySpaceNotReadStepUnread:
    'Treat the Space rows as unread, never as zero. Nothing about this deployment is established by them.',
  adminDiagAccountRemedySpaceNotReadStepClient:
    'If this is the diagnostics tab rather than a test or a future caller, it is a client defect: the tab supplies both figures, so seeing this means the read did not reach the section. Update the client.',
  adminDiagAccountRemedyCallerNotAttemptedBecause:
    'The caller stated `not-attempted` explicitly rather than leaving the field absent, so this is a report about the caller and not an inference from silence.',
  adminDiagAccountRemedyStorageEndpointAbsentSummary:
    'This server build has no route for the stored-item total. Upgrading the server fills it with no migration and no configuration — the total is computed from the item table on each request, so the first read after the upgrade is already correct for everything stored before it.',
  adminDiagAccountRemedyStorageEndpointAbsentStepUpgrade:
    'Deploy a newer server build. Nothing is broken on the running one, nothing is refused, and sync, uploads and every other row on this screen are unaffected.',
  adminDiagAccountRemedyStorageEndpointAbsentStepNotEmpty:
    'Do not read the empty rows as an empty account. On this build the file rows cover attachments only, so an account whose storage is entirely notes — which is most accounts — reads as holding nothing at all.',
  adminDiagAccountRemedyStorageEndpointAbsentStepNoConfig:
    'There is nothing to configure and nothing to restart for this. The route either exists in the image or it does not.',
  adminDiagAccountRemedyStorageEndpointAbsentBecause:
    'The item-usage request completed and the server answered that it has no such route, which is a deployment older than the figure rather than a fault in the one running.',
  adminDiagAccountRemedyStorageReadFailedSummary:
    'No answer arrived for the stored-item total. The figure is served by the SYNCING server on this session’s own credentials, so a read that will not produce it points at that service or at this session.',
  adminDiagAccountRemedyStorageReadFailedStepBackend:
    'Read the Database & internal comms section. A syncing service that is not answering reports there and is the same far end this read could not reach.',
  adminDiagAccountRemedyStorageReadFailedStepSession:
    'Check this session in the Account and access block. A session the server will not accept cannot read its own items either.',
  adminDiagAccountRemedyStorageReadFailedStepNotes:
    'Do not read this as evidence about the notes themselves. Syncing can be entirely healthy while this one read fails, and a deployment whose syncing is broken has far louder symptoms than an empty row here.',
  adminDiagAccountRemedyStorageReadFailedStepUnread: 'Treat the total as unread, never as zero.',
  adminDiagAccountRemedyStorageReadFailedBecause:
    'No answer arrived at all — a request that never completed, or one this client re-threw. A server that lacks the route answers, and that answer is reported separately.',
  adminDiagAccountRemedyStorageNotReadSummary:
    'Nothing asked how much this account has stored. That is a gap in the CALLER, not in the deployment: the diagnostics tab reads the figure from the requesting session’s own items, carrying no account identifier in either direction.',
  adminDiagAccountRemedyStorageNotReadStepUnread:
    'Treat the item rows as unread, never as zero. Nothing about this deployment is established by them.',
  adminDiagAccountRemedyStorageNotReadStepClient:
    'If this is the diagnostics tab rather than a test or a future caller, it is a client defect: the tab supplies the figure, so seeing this means the read did not reach the section. Update the client.',
  adminDiagAccountRemedyStoragePartialSummary:
    'Some of this account’s items carry no recorded size, so every figure derived from the sum — the account total included — is a lower bound rather than a measurement. Recalculating this account’s usage re-derives the missing sizes and makes it exact.',
  adminDiagAccountRemedyStoragePartialStepRecalculate:
    'Run the quota recalculation for this account from Admin → Users. It re-derives the missing sizes from the items themselves, applies immediately and needs no restart.',
  adminDiagAccountRemedyStoragePartialStepExpect:
    'Expect the row above to read "every item measured" afterwards, and the total to move. It will move UP: the items the sum could not see are real storage.',
  adminDiagAccountRemedyStoragePartialStepSafe:
    'Nothing is refused and no data is at risk in the meantime. The only thing that is wrong is the number.',
  adminDiagAccountRemedyStoragePartialBecauseReported:
    'The read completed and produced a figure, and the server also reported that some of this account’s items have no recorded payload size.',
  adminDiagAccountRemedyStoragePartialBecauseMigration:
    'The size column is nullable and was added by a migration over a table that already had rows, so items written before it carry none. That is the ordinary cause and it is not a fault.',
  adminDiagAccountRemedyQuotaExhaustedSummary:
    'This account is at or over its server file allowance, so the files server refuses new uploads. Note syncing is unaffected, which is why this presents as attachments failing and nothing else.',
  adminDiagAccountRemedyQuotaNearSummary:
    'This account is close to its server file allowance. Uploads start being refused at the ceiling, and nothing else changes when they do.',
  adminDiagAccountRemedyQuotaStepDelete:
    'Delete attachments this account no longer needs, or move them off the server. Usage is measured against uploaded file bytes, not against note content.',
  adminDiagAccountRemedyQuotaStepRaise:
    'Raise the allowance from Admin → Users for this account. It is a per-account subscription setting, so it applies immediately with no restart; -1 is the only value the files server treats as unlimited.',
  adminDiagAccountRemedyQuotaExhaustedStepExpect:
    'Expect uploads to fail outright until usage drops below the allowance. Existing files stay readable, and nothing already uploaded is at risk.',
  adminDiagAccountRemedyQuotaNearStepExpect:
    'There is still room, so nothing is failing yet. This is the row that gives a warning before the first refused upload rather than after it.',
  adminDiagAccountRemedyQuotaExhaustedBecause:
    'The reported used bytes are at or above the reported limit for this account.',
  adminDiagAccountRemedyQuotaNearBecause:
    'The reported used bytes are at or above {{percent}}% of the reported limit for this account.',
  adminDiagAccountRemedyQuotaBecauseBuckets:
    'Both figures are reported as a bucket and whole megabytes: the diagnosis needs the magnitude, and the exact size of one person’s files is not this report’s to disclose.',
} as const

export default adminAccountDiagnostics
