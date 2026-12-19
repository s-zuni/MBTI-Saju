import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Send, Sparkles } from 'lucide-react';
import ZhLayout from '../components/ZhLayout';
import { ZhConsent, ZhPersonFields } from '../components/ZhForms';
import { approxCny, ZH_CHAT, type ZhProfileInput } from '../data';
import { useZhTitle } from '../ZhShell';
import { getZhLocale, zt } from '../script';
import { useGuestProfile } from '../../hooks/useGuestProfile';
import { getServicePrice } from '../../config/creditConfig';
import {
  buildServiceRequestHeaders,
  consumePaidServiceTicket,
  isUsedReceiptError,
  startServicePayment,
} from '../../utils/servicePayCheckout';

const TOKEN_KEY = 'mbtiju_zh_chat_token';
const QUOTA_KEY = 'mbtiju_zh_chat_quota';
const MSG_KEY = 'mbtiju_zh_chat_messages';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

const WELCOME: Msg = {
  role: 'assistant',
  content: '你好！我是 MBTIJU 的 AI 命理師。我會根據你的八字與 MBTI 回答問題——學業、感情、工作、在韓國的生活都可以問我。',
};

const readNum = (k: string) => {
  try {
    return Math.max(0, Number(localStorage.getItem(k) || 0) || 0);
  } catch {
    return 0;
  }
};

const ZhChatPage: React.FC = () => {
  useZhTitle('AI 命理對話 · MBTIJU');
  const { profile: saved, updateProfile } = useGuestProfile();
  const [profile, setProfile] = useState<ZhProfileInput>({ ...saved });
  const [messages, setMessages] = useState<Msg[]>(() => {
    try {
      const raw = localStorage.getItem(MSG_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) && parsed.length ? parsed : [WELCOME];
    } catch {
      return [WELCOME];
    }
  });
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [quota, setQuota] = useState<number>(() => readNum(QUOTA_KEY));
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const checkedRef = useRef(false);

  const price = getServicePrice(ZH_CHAT.serviceType);

  const saveToken = (t: string | null, q: number) => {
    setToken(t);
    setQuota(q);
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
      localStorage.setItem(QUOTA_KEY, String(q));
    } catch {
      // ignore
    }
  };

  // 결제 후 복귀: 5회권 티켓을 채팅 전용 토큰으로 옮긴다.
  useEffect(() => {
    if (checkedRef.current) return;
    checkedRef.current = true;
    const ticket = consumePaidServiceTicket('AI_CHAT_5');
    if (ticket?.receiptToken) {
      saveToken(ticket.receiptToken, ticket.remainingUses ?? 5);
      if (ticket.payload?.draftMessage) setInput(ticket.payload.draftMessage);
      if (ticket.payload?.profile) setProfile(ticket.payload.profile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(MSG_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // ignore
    }
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const canChat = !!token && quota > 0;
  const profileReady = !!profile.birthDate;

  const handlePay = async () => {
    if (!profileReady) {
      setError(zt('請先輸入你的出生日期。'));
      return;
    }
    if (!agreed) {
      setError(zt('請先勾選同意服務條款與撤回限制說明。'));
      return;
    }
    setError('');
    setPaying(true);
    updateProfile({ ...profile });
    const res = await startServicePayment({
      serviceType: 'AI_CHAT_5',
      serviceName: zt(ZH_CHAT.title),
      returnPath: '/zh/chat',
      payload: { draftMessage: input, profile },
      customerName: profile.name || 'Guest',
      orderName: `MBTIJU ${zt(ZH_CHAT.title)} (5)`,
      successPath: '/zh/payment/success',
      failPath: '/zh/payment/fail',
    });
    if (!res.success) {
      setError(zt('無法開啟付款視窗，請稍後再試。'));
      setPaying(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sending || !canChat) return;
    setError('');
    const history = messages.filter(m => m !== WELCOME && m.content !== WELCOME.content);
    const next: Msg[] = [...messages, { role: 'user', content: text }];
    setMessages([...next, { role: 'assistant', content: '' }]);
    setInput('');
    setSending(true);
    try {
      const headers = await buildServiceRequestHeaders(token);
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          sessionId: 'guest_zh',
          message: text,
          mbti: profile.mbti || '미입력',
          birthDate: profile.birthDate,
          birthTime: profile.birthTime,
          name: profile.name,
          gender: profile.gender,
          pastContext: '',
          messages: [...history, { role: 'user', content: text }],
          locale: getZhLocale(),
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(body || `HTTP ${res.status}`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('NO_STREAM');
      const decoder = new TextDecoder();
      let full = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
        const shown = full.replace(/\*\*|__|^#+\s*/gm, '');
        setMessages([...next, { role: 'assistant', content: shown }]);
      }
      saveToken(quota - 1 > 0 ? token : null, Math.max(0, quota - 1));
    } catch (err) {
      setMessages(next.slice(0, -1));
      setInput(text);
      if (isUsedReceiptError(err)) {
        saveToken(null, 0);
        setError(zt('使用次數已用完，請重新購買 5 次券。'));
      } else {
        setError(zt('回覆失敗了，這次不會扣除次數，請再試一次。'));
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <ZhLayout>
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">
        <header>
          <Link to="/zh" className="text-xs font-bold text-violet-600">← 全部服務</Link>
          <h1 className="mt-2 text-2xl font-black text-slate-950">{ZH_CHAT.emoji} {ZH_CHAT.title}</h1>
          <p className="text-sm text-slate-600 mt-1">{ZH_CHAT.desc}</p>
          <p className="text-xs font-bold text-violet-600 mt-1">
            {canChat ? `剩餘 ${quota} 次提問` : `${price.toLocaleString()} 韓元 / 5 次提問（${approxCny(price)}）`}
          </p>
        </header>

        {(!profileReady || !canChat) && (
          <section className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3">
            <h2 className="text-sm font-black text-slate-900">你的資料（AI 會依此排八字）</h2>
            <ZhPersonFields who="me" value={profile} onChange={p => setProfile(prev => ({ ...prev, ...p }))} />
          </section>
        )}

        <section className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3 min-h-[240px]">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user' ? 'bg-violet-600 text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-md'
                }`}
              >
                {m.content || <Loader2 className="w-4 h-4 animate-spin text-violet-500" />}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </section>

        {error && <p className="text-sm font-bold text-rose-600">{error}</p>}

        {canChat ? (
          <form onSubmit={handleSend} className="flex gap-2">
            <input
              className="flex-1 px-4 py-3 rounded-2xl border border-slate-200 text-base"
              value={input}
              maxLength={500}
              onChange={e => setInput(e.target.value)}
              placeholder="例：我適合留在韓國工作嗎？"
              disabled={sending}
            />
            <button type="submit" disabled={sending || !input.trim()} className="px-4 rounded-2xl bg-violet-600 text-white disabled:opacity-50" aria-label="送出">
              {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <textarea
              className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-base"
              rows={2}
              value={input}
              maxLength={500}
              onChange={e => setInput(e.target.value)}
              placeholder="先寫下你想問的第一個問題（付款後可直接送出）"
            />
            <ZhConsent checked={agreed} onChange={setAgreed} />
            <button
              type="button"
              onClick={handlePay}
              disabled={paying}
              className="w-full py-4 rounded-2xl bg-slate-950 text-white font-black inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {paying ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-300" />}
              付款 {price.toLocaleString()} 韓元，開始 5 次提問
            </button>
            <p className="text-[11px] text-slate-400 text-center">
              送出第 1 個問題後，剩餘次數不予部分退款。清除瀏覽器資料會讓剩餘次數消失。
            </p>
          </div>
        )}
      </div>
    </ZhLayout>
  );
};

export default ZhChatPage;
