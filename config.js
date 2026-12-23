// ====== ТЦҮЗГ Видео Сургалтын Портал — Тохиргоо ======
window.SITE_CONFIG = {
  orgName: 'Төрийн цахим үйлчилгээний зохицуулалтын газар',
  shortName: 'ТЦҮЗГ',
  portalTitle: 'Цахим системүүдийн видео сургалтын портал',
  tagline: 'Төрийн цахим системүүдэд бүртгүүлэх, ашиглах видео заавар болон шууд асуулт хариултын нэгдсэн сан',
  // Supabase: зөвхөн нийтэд ил (publishable) түлхүүр. Нууц түлхүүр энд БИЧЭХГҮЙ.
  supabaseUrl: 'https://pmnadiypsqffxzepixjd.supabase.co',
  supabaseKey: 'sb_publishable_qnUhaHRuB1nQSfvtjru-DQ_53Ijeet6',
  loginDomain: 'file-portal.local'
};

// ====== Email OTP Тохиргоо ======
// Нэвтрэлт: Supabase Auth имэйл OTP (signInWithOtp) — имэйл рүү баталгаажуулах линк / код очно.
window.SMS_CONFIG = {
  mode: 'email',
  provider: 'supabase',
  resendSeconds: 60
};
