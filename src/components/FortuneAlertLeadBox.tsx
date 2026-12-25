import React, { useState } from 'react';
import { Mail, CheckCircle2, Loader2 } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useGuestProfile } from '../hooks/useGuestProfile';
import { track } from '../utils/analytics';

interface FortuneAlertLeadBoxProps {
  source?: string;
  compact?: boolean;
}

const FortuneAlertLeadBox: React.FC<FortuneAlertLeadBoxProps> = ({
  source = 'funnel_bottom',
  compact = false,
}) => {
  const { profile } = useGuestProfile();
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState(profile.birthDate || '');
  const [gender, setGender] = useState<'female' | 'male' | ''>(
    profile.gender === 'female' || profile.gender === 'male' ? profile.gender : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveBirthDate = profile.birthDate || birthDate;
  const effectiveGender =
    profile.gender === 'female' || profile.gender === 'male' ? profile.gender : gender;
  const needsBirthInput = !profile.birthDate || (profile.gender !== 'female' && profile.gender !== 'male');

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setErrorMsg('올바른 이메일 주소를 입력해 주세요.');
      return;
    }
    if (!effectiveBirthDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveBirthDate)) {
      setErrorMsg('월운 계산을 위해 생년월일을 입력해 주세요.');
      return;
    }
    if (effectiveGender !== 'female' && effectiveGender !== 'male') {
      setErrorMsg('성별을 선택해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('subscribe_fortune_alert', {
        p_email: trimmedEmail,
        p_birth_date: effectiveBirthDate,
        p_gender: effectiveGender,
        p_birth_time: profile.birthTime || null,
        p_mbti: profile.mbti && profile.mbti !== '미입력' ? profile.mbti : null,
        p_source: source,
        p_locale: 'ko',
      });
      if (error) {
        throw error;
      }
      setDone(true);
      track('fortune_alert_subscribe', { source });
    } catch {
      setErrorMsg('구독 처리 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex items-start gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div className="space-y-1 text-left">
          <p className="text-sm font-bold text-emerald-950">무료 월운 · 입춘 알림 신청이 완료되었습니다.</p>
          <p className="text-xs text-emerald-800 leading-relaxed">
            매월 1일 오전, 입력하신 생년월일({effectiveBirthDate}) 기준으로 이번 달의 핵심 기운과 주의 시기를 이메일로 보내드립니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubscribe}
      className={`rounded-2xl bg-white border border-slate-200 ${compact ? 'p-5' : 'p-6'} space-y-3.5 text-left`}
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <Mail className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h5 className="text-sm sm:text-[15px] font-bold text-slate-900">
            2027 입춘 · 매월 1일 내 월운 무료 메일 알림
          </h5>
          <p className="text-xs text-slate-500 leading-relaxed break-keep">
            회원가입 없이 이메일만 남기면, 매월 초 내 일간 기준 이달의 흐름 요약을 무료로 받아볼 수 있습니다.
          </p>
        </div>
      </div>

      {needsBirthInput && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            max="2050-12-31"
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[16px] text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
            aria-label="생년월일"
          />
          <div className="grid grid-cols-2 gap-2">
            {([
              { v: 'female', l: '여성' },
              { v: 'male', l: '남성' },
            ] as const).map((item) => (
              <button
                key={item.v}
                type="button"
                onClick={() => setGender(item.v)}
                className={`py-2.5 rounded-xl border text-sm font-semibold transition-colors ${
                  gender === item.v
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.l}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="알림 받을 이메일 주소"
          autoComplete="email"
          className="flex-1 min-w-0 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-[16px] text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
        />
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>무료 알림 신청</span>
        </button>
      </div>

      {errorMsg && <p className="text-xs font-semibold text-rose-600">{errorMsg}</p>}
      <p className="text-[11px] text-slate-400 leading-relaxed">
        수집 항목: 이메일, 생년월일시, 성별(선택 MBTI) · 목적: 월운 안내 메일 발송 · 언제든 수신거부 가능
      </p>
    </form>
  );
};

export default FortuneAlertLeadBox;
