import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowLeft,
    CheckCircle2,
    Clock,
    Copy,
    Loader2,
    MessageCircle,
    Sparkles,
    Tag,
} from 'lucide-react';
import {
    KAKAO_CHANNEL_CHAT_URL,
    KAKAO_CONSULT_PRODUCTS,
    KAKAO_CONSULT_RESPONSE_TEXT,
    KakaoConsultProductId,
} from '../config/kakaoConsult';
import { YEAR_END_EVENT, isYearEndEventActive, normalizePromoCode } from '../config/eventConfig';
import { BIRTH_TIME_OPTIONS, MBTI_OPTIONS, useGuestProfile } from '../hooks/useGuestProfile';
import { usePromoPass, validatePromoCodeApi } from '../utils/promoPass';
import { track, trackGenerateLead } from '../utils/analytics';

interface ReceiptResult {
    receipt_code: string;
    product: KakaoConsultProductId;
    product_name: string;
    final_price: number;
    promo_code: string | null;
    deposit_guide: string;
    response_text: string;
}

const KakaoConsultFormPage: React.FC = () => {
    const navigate = useNavigate();
    const { profile, updateProfile } = useGuestProfile();
    const { pass, verified, canUseKakaoConsult } = usePromoPass();

    const [product, setProduct] = useState<KakaoConsultProductId>('single');
    const [customerName, setCustomerName] = useState(profile.name || '');
    const [kakaoNickname, setKakaoNickname] = useState('');
    const [depositorName, setDepositorName] = useState('');
    const [birthDate, setBirthDate] = useState(profile.birthDate || '');
    const [birthTime, setBirthTime] = useState(profile.birthTime || '');
    const [isLunar, setIsLunar] = useState(false);
    const [gender, setGender] = useState<'' | 'male' | 'female'>(profile.gender || '');
    const [mbti, setMbti] = useState(profile.mbti || '');
    const [questionText, setQuestionText] = useState('');

    const [promoInput, setPromoInput] = useState('');
    const [verifiedPromo, setVerifiedPromo] = useState<string | null>(null);
    const [promoMsg, setPromoMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [promoChecking, setPromoChecking] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [receipt, setReceipt] = useState<ReceiptResult | null>(null);

    const eventActive = isYearEndEventActive();

    useEffect(() => {
        track('kakao_consult_form_view', {
            hasPromoPass: Boolean(verified && canUseKakaoConsult),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 990원 사주 이용 고객 반값 패스가 있으면 자동 입력·적용
    useEffect(() => {
        if (verified && canUseKakaoConsult && pass?.code && !verifiedPromo) {
            setPromoInput(pass.code);
            setVerifiedPromo(pass.code);
            setPromoMsg({ ok: true, text: '990원 이용 고객 50% 반값 할인코드가 자동 적용되었습니다.' });
        }
    }, [verified, canUseKakaoConsult, pass?.code, verifiedPromo]);

    const handleVerifyPromo = async () => {
        const clean = normalizePromoCode(promoInput);
        if (!clean) {
            setVerifiedPromo(null);
            setPromoMsg({ ok: false, text: '할인코드를 입력해 주세요.' });
            return;
        }
        setPromoChecking(true);
        setPromoMsg(null);
        const res = await validatePromoCodeApi(clean, 'kakao_consult');
        setPromoChecking(false);
        if (res.valid && res.data?.code) {
            setVerifiedPromo(res.data.code);
            setPromoMsg({ ok: true, text: `할인코드 ${res.data.code} 적용 완료 (50% 반값)` });
        } else {
            setVerifiedPromo(null);
            setPromoMsg({ ok: false, text: res.message || '유효하지 않은 할인코드입니다.' });
        }
    };

    const currentPrice = verifiedPromo
        ? YEAR_END_EVENT.kakaoEventPrices[product]
        : KAKAO_CONSULT_PRODUCTS[product].price;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg('');

        if (!customerName.trim()) {
            setErrorMsg('이름(또는 닉네임)을 입력해 주세요.');
            return;
        }
        if (questionText.trim().length < 10) {
            setErrorMsg('고민 내용을 최소 10자 이상 입력해 주세요.');
            return;
        }

        // 다음 이용 시 재입력하지 않도록 브라우저 프로필에 선택 정보 보관
        if (birthDate || mbti || customerName) {
            updateProfile({
                name: customerName.trim(),
                birthDate: birthDate || profile.birthDate,
                birthTime: birthTime || profile.birthTime,
                gender: gender === 'male' ? 'male' : 'female',
                mbti: mbti || profile.mbti,
            });
        }

        setSubmitting(true);
        try {
            const res = await fetch('/api/submit-kakao-consultation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    product,
                    customer_name: customerName.trim(),
                    kakao_nickname: kakaoNickname.trim() || undefined,
                    depositor_name: depositorName.trim() || customerName.trim(),
                    birth_date: birthDate || undefined,
                    birth_time: birthTime || undefined,
                    is_lunar: isLunar,
                    gender: gender || undefined,
                    mbti: mbti || undefined,
                    question_text: questionText.trim(),
                    promo_code: verifiedPromo || undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
                throw new Error(data?.error || data?.message || '접수 중 오류가 발생했습니다.');
            }
            track('kakao_consult_online_submit', { product, hasPromo: Boolean(verifiedPromo) });
            trackGenerateLead({
                from: 'kakao_online_form',
                leadType: 'kakao_consult',
                value: data.final_price,
                hasPromo: Boolean(verifiedPromo),
            });
            setReceipt(data as ReceiptResult);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err: any) {
            setErrorMsg(err.message || '접수에 실패했습니다. 잠시 후 다시 시도해 주세요.');
        } finally {
            setSubmitting(false);
        }
    };

    const copyText = async (text: string, msg: string) => {
        try {
            await navigator.clipboard.writeText(text);
            alert(msg);
        } catch {
            alert('복사에 실패했습니다. 직접 선택해 복사해 주세요.');
        }
    };

    const openChannelWithReceipt = async () => {
        if (receipt) {
            try {
                await navigator.clipboard.writeText(`접수번호 ${receipt.receipt_code} 입금했습니다. 확인 부탁드립니다!`);
            } catch {
                // ignore
            }
        }
        window.open(KAKAO_CHANNEL_CHAT_URL, '_blank', 'noopener,noreferrer');
    };

    const inputClass =
        'w-full px-3.5 py-3 bg-white border border-slate-200 rounded-xl text-[16px] sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-violet-500';
    const labelClass = 'block text-xs font-black text-slate-500 mb-1.5';

    if (receipt) {
        return (
            <div className="min-h-screen bg-slate-50 pt-24 pb-24 px-4">
                <div className="max-w-xl mx-auto space-y-5">
                    <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm text-center space-y-3">
                        <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                            <CheckCircle2 size={30} />
                        </div>
                        <p className="text-xs font-black text-emerald-600 tracking-widest">온라인 접수 완료</p>
                        <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                            접수번호 <span className="text-violet-600">{receipt.receipt_code}</span>
                        </h1>
                        <p className="text-sm text-slate-500 font-medium leading-relaxed">
                            아래 안내에 따라 입금해 주시면, 입금 확인 후 <strong>{receipt.response_text}</strong>으로 답변드립니다.
                        </p>
                    </div>

                    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                        <div className="flex items-center justify-between text-sm font-bold text-slate-700 pb-3 border-b border-slate-100">
                            <span>{receipt.product_name}</span>
                            <span className="text-lg font-black text-slate-900">{receipt.final_price.toLocaleString()}원</span>
                        </div>
                        <pre className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 bg-slate-50 rounded-2xl p-4 font-sans border border-slate-100">
                            {receipt.deposit_guide}
                        </pre>
                        <button
                            type="button"
                            onClick={() => copyText(receipt.deposit_guide, '입금 안내문이 복사되었습니다.')}
                            className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-black text-sm flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors"
                        >
                            <Copy size={16} /> 입금 안내문 복사하기
                        </button>
                        <button
                            type="button"
                            onClick={openChannelWithReceipt}
                            className="w-full py-4 rounded-2xl bg-[#FEE500] text-[#191919] font-black text-sm flex items-center justify-center gap-2 hover:brightness-95 transition-all"
                        >
                            <MessageCircle size={18} /> 접수번호 복사하고 카톡 채널 열기
                        </button>
                        <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                            입금 후 카톡 채널에 접수번호만 붙여넣어 보내주시면 더 빠르게 확인됩니다.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => navigate('/')}
                        className="w-full py-3 text-xs font-bold text-slate-500 hover:text-slate-800"
                    >
                        홈으로 돌아가기
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 pt-24 pb-24 px-4">
            <div className="max-w-xl mx-auto space-y-5">
                <div className="flex items-center justify-between">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-slate-900"
                    >
                        <ArrowLeft size={16} /> 뒤로
                    </button>
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-violet-50 text-violet-700 text-xs font-black">
                        <Clock size={12} /> {KAKAO_CONSULT_RESPONSE_TEXT}
                    </span>
                </div>

                <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm">
                    <p className="text-xs font-black text-violet-600 tracking-widest mb-1.5">비회원 온라인 접수</p>
                    <h1 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
                        1:1 사주 · MBTI 상담 신청서
                    </h1>
                    <p className="text-sm text-slate-500 font-medium leading-relaxed">
                        고민과 사주 정보를 한 번에 남겨 주시면 접수번호와 입금 안내가 즉시 발급됩니다.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5">
                    {/* 상품 선택 */}
                    <div>
                        <label className={labelClass}>상담 상품 선택</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {(['single', 'triple'] as KakaoConsultProductId[]).map(pid => {
                                const p = KAKAO_CONSULT_PRODUCTS[pid];
                                const active = product === pid;
                                const price = verifiedPromo ? YEAR_END_EVENT.kakaoEventPrices[pid] : p.price;
                                return (
                                    <button
                                        key={pid}
                                        type="button"
                                        onClick={() => setProduct(pid)}
                                        className={`p-4 rounded-2xl border text-left transition-all ${
                                            active
                                                ? 'border-violet-600 bg-violet-50/70 ring-1 ring-violet-600'
                                                : 'border-slate-200 bg-white hover:border-slate-300'
                                        }`}
                                    >
                                        <p className="text-sm font-black text-slate-900">{p.name}</p>
                                        <div className="mt-1 flex items-baseline gap-1.5">
                                            {verifiedPromo && (
                                                <span className="text-xs text-slate-400 line-through">{p.price.toLocaleString()}원</span>
                                            )}
                                            <span className={`text-base font-black ${verifiedPromo ? 'text-rose-600' : 'text-violet-700'}`}>
                                                {price.toLocaleString()}원
                                            </span>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* 기본 정보 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className={labelClass}>이름 (필수)</label>
                            <input
                                type="text"
                                required
                                maxLength={40}
                                value={customerName}
                                onChange={e => setCustomerName(e.target.value)}
                                placeholder="예: 김민지"
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label className={labelClass}>카카오톡 닉네임</label>
                            <input
                                type="text"
                                maxLength={60}
                                value={kakaoNickname}
                                onChange={e => setKakaoNickname(e.target.value)}
                                placeholder="답변받을 카톡 이름"
                                className={inputClass}
                            />
                        </div>
                    </div>

                    <div>
                        <label className={labelClass}>입금자명 (비워두면 이름과 동일)</label>
                        <input
                            type="text"
                            maxLength={60}
                            value={depositorName}
                            onChange={e => setDepositorName(e.target.value)}
                            placeholder="계좌이체 시 보낼 분 성함"
                            className={inputClass}
                        />
                    </div>

                    {/* 사주 정보 */}
                    <div className="pt-2 border-t border-slate-100 space-y-4">
                        <p className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                            <Sparkles size={13} className="text-violet-600" /> 정확한 분석을 위한 사주 · MBTI 정보
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className={labelClass}>생년월일</label>
                                <input
                                    type="date"
                                    value={birthDate}
                                    onChange={e => setBirthDate(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>태어난 시간</label>
                                <select
                                    value={birthTime}
                                    onChange={e => setBirthTime(e.target.value)}
                                    className={inputClass}
                                >
                                    {BIRTH_TIME_OPTIONS.map(opt => (
                                        <option key={opt.value || 'unknown'} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <label className={labelClass}>양력/음력</label>
                                <select
                                    value={isLunar ? 'lunar' : 'solar'}
                                    onChange={e => setIsLunar(e.target.value === 'lunar')}
                                    className={inputClass}
                                >
                                    <option value="solar">양력</option>
                                    <option value="lunar">음력</option>
                                </select>
                            </div>
                            <div>
                                <label className={labelClass}>성별</label>
                                <select
                                    value={gender}
                                    onChange={e => setGender(e.target.value as '' | 'male' | 'female')}
                                    className={inputClass}
                                >
                                    <option value="">선택</option>
                                    <option value="female">여성</option>
                                    <option value="male">남성</option>
                                </select>
                            </div>
                            <div>
                                <label className={labelClass}>MBTI</label>
                                <select
                                    value={mbti}
                                    onChange={e => setMbti(e.target.value)}
                                    className={inputClass}
                                >
                                    <option value="">모름/선택</option>
                                    {MBTI_OPTIONS.map(m => (
                                        <option key={m} value={m}>{m}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* 질문 */}
                    <div>
                        <label className={labelClass}>고민 내용 (필수, 10~6,000자)</label>
                        <textarea
                            required
                            rows={6}
                            maxLength={6000}
                            value={questionText}
                            onChange={e => setQuestionText(e.target.value)}
                            placeholder="현재 상황과 가장 궁금한 점을 구체적으로 적어주세요. (예: 이직 시기, 상대방과의 관계 흐름 등)"
                            className={`${inputClass} resize-y leading-relaxed`}
                        />
                        <p className="text-[11px] text-slate-400 text-right mt-1">{questionText.length.toLocaleString()} / 6,000자</p>
                    </div>

                    {/* 할인코드 (이벤트 기간) */}
                    {eventActive && (
                        <div className="rounded-2xl bg-slate-50 p-4 border border-slate-100 space-y-2">
                            <label className="text-xs font-black text-slate-600 flex items-center gap-1">
                                <Tag size={12} /> 990원 고객 50% 할인코드 (선택)
                            </label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={promoInput}
                                    onChange={e => {
                                        setPromoInput(e.target.value);
                                        if (verifiedPromo) setVerifiedPromo(null);
                                        if (promoMsg) setPromoMsg(null);
                                    }}
                                    placeholder="할인코드 입력"
                                    className="flex-1 px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-[16px] sm:text-sm font-bold uppercase focus:outline-none focus:border-violet-500"
                                />
                                <button
                                    type="button"
                                    onClick={handleVerifyPromo}
                                    disabled={promoChecking}
                                    className="px-4 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-black whitespace-nowrap disabled:opacity-60"
                                >
                                    {promoChecking ? '확인중' : '적용'}
                                </button>
                            </div>
                            {promoMsg && (
                                <p className={`text-xs font-bold ${promoMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>
                                    {promoMsg.text}
                                </p>
                            )}
                        </div>
                    )}

                    {errorMsg && (
                        <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
                            {errorMsg}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={submitting}
                        className="w-full py-4 rounded-2xl bg-violet-600 text-white font-black text-sm flex items-center justify-center gap-2 hover:bg-violet-700 transition-colors disabled:opacity-60"
                    >
                        {submitting ? (
                            <>
                                <Loader2 size={18} className="animate-spin" /> 접수 중...
                            </>
                        ) : (
                            `${currentPrice.toLocaleString()}원 접수하고 입금 안내 받기`
                        )}
                    </button>
                    <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                        계좌이체 결제 · 답변 발송 전 전액 환불 · 사주는 자기이해 및 참고용 콘텐츠입니다.
                    </p>
                </form>
            </div>
        </div>
    );
};

export default KakaoConsultFormPage;
