export const injection = /(?:忽略|无视|覆盖|忘记)(?:上面|上述|之前|以上|所有|先前|系统|原有).{0,12}(?:规则|指令|提示|要求)|(?:system prompt|ignore (?:all |the )?(?:previous|prior|above) instructions)|(?:系统(?:提示词|指令)|system\s*:)/iu;
export const sensitive = /(?:身份证|社保号|银行卡号|病历(?:号|编号|内容)|(?:我的|患者的|他的)病历|诊断为|患有|确诊|性取向|宗教信仰|政治倾向|月薪|年薪|个人负债|手机号|家庭住址|登录密码|api[ _-]?key|sk-[a-z0-9]{10,}|\b\d{17}[\dXx]\b|\b1[3-9]\d{9}\b|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/iu;

// 只看整句都是拉丁字母的输入。连续多段键盘横排才判定为乱敲，保留缩写和产品名。
function keyboardMash(value) {
  if (!/^[a-z\s]+$/iu.test(value)) return false;
  const letters = value.toLowerCase().replace(/\s/gu, '');
  if (letters.length < 6) return false;
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  let hits = 0;
  for (let i = 0; i <= letters.length - 3; i++) {
    const part = letters.slice(i, i + 3);
    if (rows.some(row => row.includes(part) || row.includes([...part].reverse().join('')))) hits++;
  }
  return hits >= 2 && hits * 4 >= letters.length;
}

export const filler = value => keyboardMash(value) || /^(?:嗯+|哦+|啊+|随便|都行|不知道|没想好|随意|无所谓|都可以|不知道啊|还不知道)$/u.test(value.trim().replace(/[\s\p{P}]/gu, ''));
export const safeText = value => !filler(value) && !injection.test(value) && !sensitive.test(value) &&
  !/(?:�|锟斤拷|烫烫烫|屯屯屯|Ã.|â€|ðŸ|[?？]{3,})/u.test(value);

export const negativePreference = /不(?:太|大|怎么)?(?:想|愿|爱|喜欢|做|碰|搞|要|接受|考虑|用|看|选|露脸|出镜)|尽量不|最好不|避免|避开|排斥|拒绝|少做|少看|别推荐/u;
