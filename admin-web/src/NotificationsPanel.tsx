import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Loader2,
  Mail,
  MessageSquare,
  Search,
  Send,
  Users,
} from 'lucide-react';
import {
  dispatchAdminNotifications,
  type NotificationBackendStatus,
} from './adminStore';
import type {
  MonetizationConfig,
  NotificationLogRecord,
  PlanId,
  UserAnalyticsRecord,
  UserContactSummary,
} from './monetization';

interface NotificationsPanelProps {
  users: UserAnalyticsRecord[];
  contactsMap: Map<string, UserContactSummary>;
  logs: NotificationLogRecord[];
  monetizationConfig: MonetizationConfig;
  backendStatus: NotificationBackendStatus | null;
  selectedUserUids: string[];
  onChangeSelectedUserUids: (next: string[]) => void;
  onLogAppended: (log: NotificationLogRecord) => void;
}

const TEMPLATES: Array<{
  key: string;
  label: string;
  subject: string;
  message: string;
}> = [
  {
    key: 'custom',
    label: 'Custom Message',
    subject: '',
    message: '',
  },
  {
    key: 'plan_upgrade',
    label: 'Plan Upgrade / Renewal',
    subject: 'Unlock Unlimited KaamSetu Plus Document & Voice Help',
    message:
      'Namaste from KaamSetu! Upgrade to KaamSetu Plus for unlimited AI document verification, live voice help in 23 Indian languages, and instant SMS scheme alerts.',
  },
  {
    key: 'scheme_alert',
    label: 'New Welfare Scheme Alert',
    subject: 'New Government Scheme Added to KaamSetu Catalog',
    message:
      'New welfare schemes have been synced to KaamSetu. Open the app to check your eligibility checklist and required papers before visiting a Jan Seva Kendra.',
  },
  {
    key: 'maintenance_notice',
    label: 'Platform & Support Notice',
    subject: 'KaamSetu Service Notice',
    message:
      'Important update from KaamSetu Team: Please check the latest scheme guidelines inside the Citizen App. Your saved checklists remain safe in Cloud Firestore.',
  },
];

export default function NotificationsPanel({
  users,
  contactsMap,
  logs,
  monetizationConfig,
  backendStatus,
  selectedUserUids,
  onChangeSelectedUserUids,
  onLogAppended,
}: NotificationsPanelProps) {
  const [audience, setAudience] = useState<'all' | 'multi' | 'single'>(() =>
    selectedUserUids.length === 1 ? 'single' : selectedUserUids.length > 1 ? 'multi' : 'all'
  );
  const [allPlanFilter, setAllPlanFilter] = useState<'all' | PlanId>('all');
  const [singleUid, setSingleUid] = useState<string>(
    () => selectedUserUids[0] || users[0]?.ownerId || ''
  );
  const [userPickerSearch, setUserPickerSearch] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [sendSms, setSendSms] = useState(true);
  const [templateKey, setTemplateKey] = useState('custom');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(selectedUserUids), [selectedUserUids]);

  const pickerFilteredUsers = useMemo(() => {
    const q = userPickerSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const c = contactsMap.get(u.ownerId);
      return (
        u.displayLabel.toLowerCase().includes(q) ||
        u.ownerId.toLowerCase().includes(q) ||
        (c?.email || '').toLowerCase().includes(q) ||
        (u.mobileMasked || '').toLowerCase().includes(q)
      );
    });
  }, [users, contactsMap, userPickerSearch]);

  const targetedUsers = useMemo(() => {
    if (audience === 'single') {
      const targetId = singleUid || users[0]?.ownerId;
      return targetId ? users.filter((u) => u.ownerId === targetId) : [];
    }
    if (audience === 'multi') {
      return users.filter((u) => selectedSet.has(u.ownerId));
    }
    return allPlanFilter === 'all' ? users : users.filter((u) => u.planId === allPlanFilter);
  }, [audience, singleUid, users, selectedSet, allPlanFilter]);

  const channelSummary = useMemo(() => {
    let emailReady = 0;
    let smsReady = 0;
    for (const u of targetedUsers) {
      const c = contactsMap.get(u.ownerId);
      if (c?.email && c.emailOptIn !== false) emailReady += 1;
      if (c?.mobileNumber && c.smsOptIn !== false) smsReady += 1;
    }
    return { total: targetedUsers.length, emailReady, smsReady };
  }, [targetedUsers, contactsMap]);

  const handleApplyTemplate = (key: string) => {
    setTemplateKey(key);
    const tpl = TEMPLATES.find((t) => t.key === key);
    if (tpl && key !== 'custom') {
      setSubject(tpl.subject);
      setMessage(tpl.message);
    }
    setResultBanner(null);
    setErrorMsg(null);
  };

  const toggleMultiUid = (uid: string) => {
    const next = new Set(selectedSet);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    onChangeSelectedUserUids(Array.from(next));
  };

  const handleSelectAllFiltered = () => {
    const next = new Set(selectedSet);
    for (const u of pickerFilteredUsers) next.add(u.ownerId);
    onChangeSelectedUserUids(Array.from(next));
  };

  const handleDispatch = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResultBanner(null);

    const channels: Array<'email' | 'sms'> = [];
    if (sendEmail) channels.push('email');
    if (sendSms) channels.push('sms');
    if (channels.length === 0) {
      setErrorMsg('Select at least one delivery channel (Email or Mobile SMS).');
      return;
    }
    if (targetedUsers.length === 0) {
      setErrorMsg('Select at least one citizen recipient before sending.');
      return;
    }
    if (channels.includes('email') && subject.trim().length < 2) {
      setErrorMsg('Enter an email subject line (at least 2 characters).');
      return;
    }
    if (message.trim().length < 3) {
      setErrorMsg('Enter a notification message (at least 3 characters).');
      return;
    }

    setSending(true);
    try {
      const recipients = targetedUsers.map((u) => {
        const contact = contactsMap.get(u.ownerId);
        return {
          uid: u.ownerId,
          displayLabel: u.displayLabel,
          email: contact?.email || '',
          mobileNumber: contact?.mobileNumber || '',
          smsOptIn: contact ? contact.smsOptIn : u.smsOptIn ?? true,
          emailOptIn: contact ? contact.emailOptIn : true,
          planId: u.planId,
        };
      });

      const res = await dispatchAdminNotifications({
        audience,
        channels,
        subject: subject.trim(),
        message: message.trim(),
        templateKey,
        recipients,
      });

      onLogAppended(res.logRecord);
      setResultBanner(
        `Broadcast logged (${res.logRecord.audience}): ${res.logRecord.emailSentCount} Email(s) [${res.emailMode}] · ${res.logRecord.smsSentCount} SMS [${res.smsMode}] · ${res.logRecord.failedCount} skipped/failed.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to dispatch notifications.');
    } finally {
      setSending(false);
    }
  };

  const smsSegments = Math.max(1, Math.ceil(Math.max(1, message.trim().length) / 160));

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-[17px] font-semibold text-on-surface">
              Broadcast Email &amp; Mobile SMS Notifications
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">
              Target all users, a multi-selected group, or a single citizen. Dispatches via Spring Boot / Express and records immutable audit logs in Firestore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-[8px] border border-outline-variant bg-surface-low text-on-surface">
              Email: {backendStatus?.emailProvider || 'log-only'}
            </span>
            <span className="px-2.5 py-1 rounded-[8px] border border-outline-variant bg-surface-low text-on-surface">
              SMS: {backendStatus?.smsProvider || 'log-only'}
            </span>
          </div>
        </div>

        {(monetizationConfig.emailNotificationsEnabled === false ||
          monetizationConfig.smsNotificationsEnabled === false) && (
          <div className="rounded-[12px] border border-outline-variant bg-warning-container/60 px-4 py-2.5 text-xs text-on-warning-container">
            Platform preference notice:
            {monetizationConfig.emailNotificationsEnabled === false ? ' Automated citizen emails are paused in Pricing & Controls.' : ''}
            {monetizationConfig.smsNotificationsEnabled === false ? ' Automated citizen SMS alerts are paused in Pricing & Controls.' : ''}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-[12px] border border-outline-variant bg-warning-container/75 px-4 py-2.5 text-xs text-on-warning-container">
            {errorMsg}
          </div>
        )}

        {resultBanner && (
          <div className="rounded-[12px] border border-primary/30 bg-success-container/70 px-4 py-2.5 text-xs font-medium text-on-surface flex items-center gap-2">
            <Check className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>{resultBanner}</span>
          </div>
        )}

        <form onSubmit={handleDispatch} className="flex flex-col gap-5">
          {/* Step 1: Audience Mode */}
          <div className="flex flex-col gap-3">
            <span className="text-xs font-semibold text-on-surface">1. Select Recipients</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'all', title: 'All Users', desc: 'Entire user base or filtered by plan' },
                  {
                    id: 'multi',
                    title: `Multi-Select (${selectedUserUids.length})`,
                    desc: 'Pick multiple specific citizens',
                  },
                  { id: 'single', title: 'Single User', desc: 'Send to one individual citizen' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAudience(opt.id)}
                  className={`text-left p-3 rounded-[12px] border transition-colors cursor-pointer ${
                    audience === opt.id
                      ? 'border-primary bg-primary/8 text-on-surface'
                      : 'border-outline-variant bg-surface-low text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <div className="text-xs font-semibold text-on-surface">{opt.title}</div>
                  <div className="text-[11px] mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>

            {audience === 'all' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-on-surface-variant font-medium">Filter plan tier:</span>
                {(
                  [
                    ['all', 'All Tiers'],
                    ['free', 'Free Citizen'],
                    ['plus', 'KaamSetu Plus'],
                    ['csc_partner', 'CSC Partner'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAllPlanFilter(val)}
                    className={`px-2.5 py-1 rounded-[8px] border text-xs font-semibold cursor-pointer ${
                      allPlanFilter === val
                        ? 'border-primary bg-primary text-on-primary'
                        : 'border-outline-variant bg-surface-low text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}

            {audience === 'single' && (
              <label className="flex flex-col gap-1 text-xs font-medium text-on-surface max-w-xl">
                <span>Recipient Citizen</span>
                <select
                  value={singleUid || users[0]?.ownerId || ''}
                  onChange={(e) => setSingleUid(e.target.value)}
                  className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-medium text-on-surface"
                >
                  {users.length === 0 ? (
                    <option value="">No signed-in users available yet</option>
                  ) : (
                    users.map((u) => {
                      const c = contactsMap.get(u.ownerId);
                      return (
                        <option key={u.ownerId} value={u.ownerId}>
                          {u.displayLabel} ({u.planId})
                          {c?.email ? ` · ${c.email}` : ''}
                          {u.mobileMasked ? ` · ${u.mobileMasked}` : c?.mobileNumber ? ` · ${c.mobileNumber}` : ''}
                        </option>
                      );
                    })
                  )}
                </select>
              </label>
            )}

            {audience === 'multi' && (
              <div className="border border-outline-variant rounded-[12px] overflow-hidden">
                <div className="p-3 bg-surface-low border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex items-center flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 text-on-surface-variant" aria-hidden="true" />
                    <input
                      type="search"
                      value={userPickerSearch}
                      onChange={(e) => setUserPickerSearch(e.target.value)}
                      placeholder="Search citizen, email, or phone..."
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      className="px-2.5 py-1 rounded-[7px] border border-outline-variant bg-surface-lowest font-semibold hover:bg-surface-container cursor-pointer"
                    >
                      Select Visible ({pickerFilteredUsers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeSelectedUserUids([])}
                      className="px-2.5 py-1 rounded-[7px] border border-outline-variant bg-surface-lowest text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-outline-variant bg-surface-lowest">
                  {pickerFilteredUsers.length === 0 ? (
                    <div className="p-4 text-xs text-on-surface-variant text-center">
                      No matching users found.
                    </div>
                  ) : (
                    pickerFilteredUsers.map((u) => {
                      const c = contactsMap.get(u.ownerId);
                      const checked = selectedSet.has(u.ownerId);
                      return (
                        <label
                          key={u.ownerId}
                          className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs hover:bg-surface-low/60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMultiUid(u.ownerId)}
                              className="w-4 h-4 accent-primary cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-on-surface truncate">
                                {u.displayLabel}
                              </div>
                              <div className="text-[11px] text-on-surface-variant truncate font-mono">
                                {c?.email || 'No email'} · {u.mobileMasked || (c?.mobileNumber ? 'SMS ready' : 'No mobile')}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] uppercase text-on-surface-variant shrink-0">
                            {u.planId}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs text-on-surface-variant bg-surface-low border border-outline-variant rounded-[10px] px-3.5 py-2">
              <Users className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span className="font-semibold text-on-surface tabular-nums">
                {channelSummary.total} recipient(s) selected
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{channelSummary.emailReady} reachable by Email</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{channelSummary.smsReady} opted-in for SMS</span>
            </div>
          </div>

          {/* Step 2: Delivery Channels & Templates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-on-surface">2. Delivery Channels</span>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-[10px] border border-outline-variant bg-surface-low cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendEmail}
                    onChange={(e) => setSendEmail(e.target.checked)}
                    className="w-4 h-4 accent-primary cursor-pointer"
                  />
                  <Mail className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span className="font-semibold text-on-surface">Email Notification</span>
                </label>

                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-[10px] border border-outline-variant bg-surface-low cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendSms}
                    onChange={(e) => setSendSms(e.target.checked)}
                    className="w-4 h-4 accent-primary cursor-pointer"
                  />
                  <MessageSquare className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span className="font-semibold text-on-surface">Mobile SMS</span>
                </label>
              </div>
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-on-surface">
              <span>Quick Message Template</span>
              <select
                value={templateKey}
                onChange={(e) => handleApplyTemplate(e.target.value)}
                className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-medium text-on-surface"
              >
                {TEMPLATES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Step 3: Subject & Body */}
          {sendEmail && (
            <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
              <span>Email Subject</span>
              <input
                type="text"
                maxLength={160}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Enter email notification subject..."
                className="px-3.5 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-sm text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none"
              />
            </label>
          )}

          <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
            <div className="flex items-center justify-between gap-2">
              <span>Message Content (used for Email body and SMS text)</span>
              <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                {message.length}/1000 chars · ~{smsSegments} SMS segment(s)
              </span>
            </div>
            <textarea
              rows={4}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your announcement, plan alert, or scheme update..."
              className="px-3.5 py-2.5 rounded-[10px] bg-surface-low border border-outline-variant text-sm text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-on-surface-variant">
              Daily backend safety cap: {backendStatus?.limits.globalSentToday ?? 0}/
              {backendStatus?.limits.maxGlobalPerDay ?? 500} global notifications today
            </span>
            <button
              type="submit"
              disabled={sending || targetedUsers.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 cursor-pointer"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {sending
                  ? 'Sending Notifications...'
                  : `Send to ${targetedUsers.length} Recipient(s)`}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Dispatch Audit History */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[16px] overflow-hidden">
        <div className="px-5 py-4 border-b border-outline-variant flex items-center justify-between gap-2">
          <h3 className="font-headline text-[16px] font-semibold text-on-surface">
            Notification Dispatch History (<code className="font-mono text-xs">notification_logs</code>)
          </h3>
          <span className="font-mono text-xs text-on-surface-variant tabular-nums">
            {logs.length} logs
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-on-surface-variant">
            No broadcasts sent yet. Sent email and SMS dispatches appear here for audit tracking.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-low text-on-surface-variant text-left">
                  <th className="px-4 py-2.5 font-medium">Audience</th>
                  <th className="px-4 py-2.5 font-medium">Channels</th>
                  <th className="px-4 py-2.5 font-medium">Subject &amp; Preview</th>
                  <th className="px-4 py-2.5 font-medium text-right">Email</th>
                  <th className="px-4 py-2.5 font-medium text-right">SMS</th>
                  <th className="px-4 py-2.5 font-medium">Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {logs.map((l) => (
                  <tr key={l.logId} className="hover:bg-surface-low/60">
                    <td className="px-4 py-2.5 font-mono uppercase text-on-surface whitespace-nowrap">
                      {l.audience} ({l.recipientCount})
                    </td>
                    <td className="px-4 py-2.5 font-mono text-on-surface-variant whitespace-nowrap">
                      {l.channels.join(', ')}
                    </td>
                    <td className="px-4 py-2.5 max-w-md">
                      {l.subject && <div className="font-semibold text-on-surface truncate">{l.subject}</div>}
                      <div className="text-on-surface-variant truncate">{l.messagePreview}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-primary font-semibold">
                      {l.emailSentCount}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-primary font-semibold">
                      {l.smsSentCount}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-on-surface-variant whitespace-nowrap">
                      {l.mode}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
