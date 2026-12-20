import { useCallback, useEffect, useMemo, useState } from 'react';
import Button from '../../components/common/Button.jsx';
import Icon from '../../components/common/Icon.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Notice from '../../components/common/Notice.jsx';
import Spinner from '../../components/common/Spinner.jsx';
import SearchInput from '../../components/dashboard/SearchInput.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  fetchFolders, fetchMessages, fetchMessage, setMessageFlags, deleteMessage, sendMail, attachmentUrl,
} from '../../services/adminMailService.js';
import { fmtDate } from '../../utils/format.js';
import { COMPANY } from '../../constants/company.js';

const who = (a) => a?.name || a?.address || 'Unknown sender';
const shortDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
    : fmtDate(iso, { year: undefined });
};
const fileSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const quoted = (m) => `\n\nOn ${fmtDate(m.date, { hour: 'numeric', minute: '2-digit' })}, ${who(m.from)} wrote:\n${(m.text || '').split('\n').map((l) => `> ${l}`).join('\n')}`;

/**
 * Message body: the cleaned email in a sandboxed frame. A Content-Security-Policy inside the
 * frame blocks every remote load (tracking pixels, fonts, CSS images) until "Show images".
 */
function Body({ message, showImages }) {
  const [height, setHeight] = useState(240);
  const doc = useMemo(() => {
    if (!message.html) return '';
    const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:${showImages ? ' https: http:' : ''}; img-src data:${showImages ? ' https: http:' : ''}`;
    return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><meta name="viewport" content="width=device-width"><style>html,body{margin:0;padding:0}body{font:15px/1.55 Arial,Helvetica,sans-serif;color:#2B2B2B;background:#fff;word-wrap:break-word;overflow-x:auto}img{max-width:100%;height:auto}table{max-width:100%}</style>${message.html}`;
  }, [message.html, showImages]);

  if (!message.html) return <pre className="mail-text">{message.text || '(This message has no content.)'}</pre>;
  const fit = (e) => {
    const d = e.target.contentDocument;
    if (!d) return;
    const measure = () => { const h = Math.max(d.documentElement.scrollHeight, d.body?.scrollHeight || 0); if (h) setHeight(Math.min(Math.max(h + 4, 120), 4000)); };
    measure();
    // Images arrive after the first paint, so keep the frame as tall as the content.
    if (typeof ResizeObserver !== 'undefined' && d.body) new ResizeObserver(measure).observe(d.body);
  };
  return (
    <>
      <iframe
        key={`${message.uid}-${showImages}`} title="Message content" className="mail-frame" srcDoc={doc} style={{ height }}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" onLoad={fit}
      />
    </>
  );
}

function Compose({ draft, onClose, onSent }) {
  const [form, setForm] = useState(draft);
  const [state, setState] = useState({ busy: false, error: '' });
  const [showCc, setShowCc] = useState(Boolean(draft.cc));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const emails = (v) => v.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);

  const submit = async (e) => {
    e.preventDefault();
    const valid = (a) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a);
    const bad = [['To', emails(form.to)], ['Cc', emails(form.cc)]].find(([, list]) => list.some((a) => !valid(a)));
    if (bad) {
      const wrong = bad[1].find((a) => !valid(a));
      setState({ busy: false, error: `“${wrong}” in the ${bad[0]} field isn’t an email address. Type the message itself in the large box below Subject.` });
      return;
    }
    if (!emails(form.to).length) { setState({ busy: false, error: 'Add at least one email address in the To field.' }); return; }
    setState({ busy: true, error: '' });
    try {
      await sendMail({
        to: emails(form.to), cc: emails(form.cc), subject: form.subject, text: form.text,
        ...(draft.inReplyTo ? { inReplyTo: draft.inReplyTo, references: draft.references } : {}),
      });
      onSent();
    } catch (err) {
      setState({ busy: false, error: err.message });
    }
  };

  return (
    <form className="mail-compose" onSubmit={submit}>
      <header className="thread-head">
        <h2>{draft.inReplyTo ? 'Reply' : 'New message'}</h2>
        <button type="button" className="icon-btn" aria-label="Discard and close" onClick={onClose}><Icon name="x" /></button>
      </header>
      <div className="mail-compose-fields">
        <label className="mail-field"><span>To</span><input className="input" value={form.to} onChange={set('to')} placeholder="name@example.com" autoComplete="off" required /></label>
        {showCc
          ? <label className="mail-field"><span>Cc</span><input className="input" value={form.cc} onChange={set('cc')} placeholder="Optional: more email addresses" autoComplete="off" /></label>
          : <div className="mail-field"><span /><button type="button" className="link mail-cc-link" onClick={() => setShowCc(true)}>Add Cc</button></div>}
        <label className="mail-field"><span>Subject</span><input className="input" value={form.subject} onChange={set('subject')} placeholder="Subject" maxLength={200} required /></label>
        <label className="sr-only" htmlFor="mail-body">Message</label>
        <textarea id="mail-body" className="input mail-body-input" value={form.text} onChange={set('text')} placeholder="Type your message here…" required />
      </div>
      {state.error && <Notice tone="error" className="thread-error">{state.error}</Notice>}
      <footer className="composer">
        <Button type="submit" icon="send" loading={state.busy}>Send</Button>
        <Button variant="ghost" onClick={onClose} disabled={state.busy}>Discard</Button>
      </footer>
    </form>
  );
}

export default function AdminMailPage() {
  useDocumentTitle('Mail', undefined, { noindex: true });
  const [folders, setFolders] = useState([]);
  const [folder, setFolder] = useState('INBOX');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [list, setList] = useState({ items: [], total: 0, perPage: 25 });
  const [listState, setListState] = useState({ loading: true, error: null });
  const [openUid, setOpenUid] = useState(null);
  const [message, setMessage] = useState(null);
  const [msgState, setMsgState] = useState({ loading: false, error: null });
  const [compose, setCompose] = useState(null);
  const [toast, setToast] = useState('');
  const [alwaysImages, setAlwaysImages] = useState(() => { try { return localStorage.getItem('rmc_mail_images') === '1'; } catch { return false; } });
  const [imagesOn, setImagesOn] = useState(false);
  useEffect(() => { setImagesOn(false); }, [openUid, folder]);
  const showImages = alwaysImages || imagesOn;
  const rememberImages = () => { try { localStorage.setItem('rmc_mail_images', '1'); } catch { /* ignore */ } setAlwaysImages(true); };

  useEffect(() => { const t = setTimeout(() => { setSearch(query.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [query]);

  const loadFolders = useCallback(() => fetchFolders().then(setFolders).catch(() => {}), []);
  useEffect(() => { loadFolders(); }, [loadFolders]);

  const loadList = useCallback(() => {
    setListState((s) => ({ ...s, loading: true, error: null }));
    return fetchMessages({ folder, page, q: search })
      .then((d) => { setList(d); setListState({ loading: false, error: null }); })
      .catch((error) => setListState({ loading: false, error }));
  }, [folder, page, search]);
  useEffect(() => { loadList(); }, [loadList]);

  useEffect(() => {
    if (openUid == null) { setMessage(null); return undefined; }
    let alive = true;
    setMsgState({ loading: true, error: null });
    fetchMessage(folder, openUid)
      .then((m) => {
        if (!alive) return;
        setMessage(m); setMsgState({ loading: false, error: null });
        setList((l) => ({ ...l, items: l.items.map((i) => (i.uid === openUid ? { ...i, seen: true } : i)) }));
        loadFolders();
      })
      .catch((error) => alive && setMsgState({ loading: false, error }));
    return () => { alive = false; };
  }, [openUid, folder, loadFolders]);

  const flash = (text) => { setToast(text); setTimeout(() => setToast(''), 4000); };
  const pickFolder = (path) => { setFolder(path); setPage(1); setOpenUid(null); setCompose(null); setQuery(''); };

  const toggleStar = async () => {
    const flagged = !message.flagged;
    setMessage({ ...message, flagged });
    setList((l) => ({ ...l, items: l.items.map((i) => (i.uid === message.uid ? { ...i, flagged } : i)) }));
    try { await setMessageFlags(folder, message.uid, { flagged }); } catch (e) { flash(e.message); }
  };
  const markUnread = async () => {
    try { await setMessageFlags(folder, message.uid, { seen: false }); setOpenUid(null); loadList(); loadFolders(); } catch (e) { flash(e.message); }
  };
  const remove = async () => {
    try { await deleteMessage(folder, message.uid); setOpenUid(null); flash('Message deleted.'); loadList(); loadFolders(); } catch (e) { flash(e.message); }
  };

  const reply = (all) => {
    const to = [message.replyTo?.address || message.from.address];
    const me = COMPANY.email;
    const cc = all ? [...message.to, ...message.cc].map((a) => a.address).filter((a) => a && a !== me && !to.includes(a)) : [];
    setCompose({
      to: to.join(', '), cc: cc.join(', '),
      subject: /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`,
      text: quoted(message), inReplyTo: message.messageId || undefined, references: message.references,
    });
  };
  const forward = () => setCompose({
    to: '', cc: '', subject: /^fwd?:/i.test(message.subject) ? message.subject : `Fwd: ${message.subject}`,
    text: `\n\n---------- Forwarded message ----------\nFrom: ${who(message.from)} <${message.from.address}>\nDate: ${fmtDate(message.date)}\nSubject: ${message.subject}\n\n${message.text || ''}`,
  });

  const pages = Math.max(1, Math.ceil(list.total / list.perPage));
  const current = folders.find((f) => f.path === folder);

  return (
    <div className="admin-mail">
      {toast && <Notice tone="info" className="mail-toast">{toast}</Notice>}
      <div className="messages mail">
        <section className="inbox" aria-label="Mailbox">
          <header className="inbox-head">
            <h2>{current?.name || 'Inbox'}</h2>
            <Button size="sm" icon="plus" onClick={() => { setOpenUid(null); setCompose({ to: '', cc: '', subject: '', text: '' }); }}>Compose</Button>
          </header>
          {folders.length > 0 && (
            <div className="mail-folders" role="tablist" aria-label="Folders">
              {folders.map((f) => (
                <button key={f.path} type="button" role="tab" aria-selected={f.path === folder} className={`mail-folder${f.path === folder ? ' is-active' : ''}`} onClick={() => pickFolder(f.path)}>
                  {f.name}{f.unseen > 0 && f.kind !== 'trash' && <span className="mail-count">{f.unseen}</span>}
                </button>
              ))}
            </div>
          )}
          <SearchInput label="Search mail" value={query} onChange={setQuery} />
          {listState.loading && !list.items.length ? (
            <div className="mail-loading"><Spinner size={24} label="Loading mail…" /></div>
          ) : listState.error ? (
            <Notice tone="error" title="We couldn’t load the mailbox" action={<Button size="sm" variant="outline" onClick={loadList}>Try again</Button>}>{listState.error.message}</Notice>
          ) : list.items.length ? (
            <ul className="inbox-list">
              {list.items.map((m) => (
                <li key={m.uid}>
                  <button type="button" className={`inbox-item mail-item${openUid === m.uid ? ' is-active' : ''}${m.seen ? '' : ' is-unread'}`} onClick={() => { setCompose(null); setOpenUid(m.uid); }} aria-pressed={openUid === m.uid}>
                    <span className="inbox-avatar"><Icon name="mail" /></span>
                    <span className="inbox-body"><strong>{who(m.from)}</strong><small>{m.subject}</small></span>
                    <span className="inbox-meta"><small>{shortDate(m.date)}</small>{!m.seen && <span className="unread-dot" aria-label="Unread" />}{m.flagged && <Icon name="star" />}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="mail" title={search ? 'No matches' : 'Nothing here'} text={search ? 'Try a different search.' : 'This folder is empty.'} dashed={false} />
          )}
          {pages > 1 && (
            <nav className="mail-pager" aria-label="Pages">
              <Button size="sm" variant="outline" icon="arrow-left" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Newer messages" />
              <span>Page {page} of {pages}</span>
              <Button size="sm" variant="outline" iconRight="arrow-right" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Older messages" />
            </nav>
          )}
        </section>

        <section className="thread" aria-label="Message">
          {compose ? (
            <Compose key={compose.subject + compose.to} draft={compose} onClose={() => setCompose(null)} onSent={() => { setCompose(null); flash('Message sent.'); if (current?.kind === 'sent') loadList(); }} />
          ) : openUid == null ? (
            <div className="thread-empty"><EmptyState icon="mail" title="Select a message" text="Choose a message from the list to read it, or compose a new one." dashed={false} /></div>
          ) : msgState.loading ? (
            <div className="thread-empty"><Spinner size={28} label="Opening message…" /></div>
          ) : msgState.error ? (
            <div className="thread-empty"><Notice tone="error" title="We couldn’t open this message">{msgState.error.message}</Notice></div>
          ) : message && (
            <article className="mail-view">
              <header className="thread-head">
                <div><h2>{message.subject}</h2></div>
                <div className="mail-actions">
                  <button type="button" className="icon-btn" onClick={toggleStar} aria-label={message.flagged ? 'Remove star' : 'Star message'} aria-pressed={message.flagged}><Icon name="star" /></button>
                  <button type="button" className="icon-btn" onClick={markUnread} aria-label="Mark as unread"><Icon name="eye" /></button>
                  <button type="button" className="icon-btn" onClick={remove} aria-label="Delete message"><Icon name="trash" /></button>
                </div>
              </header>
              <div className="mail-meta">
                <strong>{who(message.from)}</strong> <small>&lt;{message.from.address}&gt;</small>
                <small>To: {message.to.map((a) => a.address).join(', ') || '—'}{message.cc.length > 0 && ` · Cc: ${message.cc.map((a) => a.address).join(', ')}`}</small>
                <small>{fmtDate(message.date, { hour: 'numeric', minute: '2-digit' })}</small>
              </div>
              {message.html && message.hasRemoteImages && !showImages && (
                <Notice tone="info" className="mail-images-note" action={(
                  <span className="review-actions">
                    <Button size="sm" onClick={() => setImagesOn(true)}>Show images</Button>
                    <Button size="sm" variant="outline" onClick={rememberImages}>Always show</Button>
                  </span>
                )}>
                  Images are hidden to protect your privacy. Senders can use them to see when you open a message.
                </Notice>
              )}
              <div className="mail-content"><Body message={message} showImages={showImages} /></div>
              {message.attachments.length > 0 && (
                <ul className="mail-attachments" aria-label="Attachments">
                  {message.attachments.map((a) => (
                    <li key={a.index}><a className="link" href={attachmentUrl(folder, message.uid, a.index)} download><Icon name="paperclip" />{a.filename} <small>({fileSize(a.size)})</small></a></li>
                  ))}
                </ul>
              )}
              <footer className="composer">
                <Button icon="send" onClick={() => reply(false)}>Reply</Button>
                {(message.to.length + message.cc.length) > 1 && <Button variant="outline" onClick={() => reply(true)}>Reply all</Button>}
                <Button variant="outline" onClick={forward}>Forward</Button>
              </footer>
            </article>
          )}
        </section>
      </div>
    </div>
  );
}
