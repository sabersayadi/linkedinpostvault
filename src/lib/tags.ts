import type { AutoTag, SavedItem, TagSource } from './types';

/**
 * On-device auto-tagging.
 *
 * The tagger combines three signals:
 *   1. Explicit hashtags (strongest signal).
 *   2. A LinkedIn-focused topic lexicon (phrases such as "product discovery" or "RAG").
 *   3. Repeated keyphrases lifted from the post and OCR text.
 *
 * Everything runs locally, deterministically and with no network access.
 */

interface Topic {
  label: string;
  terms: string[];
  weight?: number;
}

const TOPICS: Topic[] = [
  {
    label: 'Artificial Intelligence',
    terms: ['artificial intelligence', 'generative ai', 'gen ai', 'genai', 'ai', 'ai-powered', 'machine intelligence'],
  },
  {
    label: 'Machine Learning',
    terms: ['machine learning', 'ml', 'deep learning', 'neural network*', 'pytorch', 'tensorflow', 'model training', 'scikit-learn'],
  },
  {
    label: 'LLMs',
    terms: ['llm*', 'large language model*', 'gpt*', 'chatgpt', 'claude', 'gemini', 'llama', 'foundation model*', 'prompt engineering', 'rag', 'retrieval-augmented generation'],
  },
  {
    label: 'AI Agents',
    terms: ['ai agent*', 'agentic', 'autonomous agent*', 'multi-agent', 'agent workflow*', 'tool calling', 'copilot*'],
  },
  {
    label: 'Data Science',
    terms: ['data science', 'data scientist*', 'predictive model*', 'statistical model*', 'statistics'],
  },
  {
    label: 'Data Analytics',
    terms: ['analytics', 'data analysis', 'data-driven', 'business intelligence', 'power bi', 'tableau', 'data storytelling'],
  },
  {
    label: 'Data Engineering',
    terms: ['data engineering', 'data pipeline*', 'etl', 'data warehouse*', 'spark', 'dbt', 'airflow', 'snowflake', 'databricks', 'data lake*'],
  },
  {
    label: 'Software Engineering',
    terms: ['software engineering', 'software engineer*', 'software development', 'developer*', 'coding', 'programming', 'clean code', 'refactoring', 'system design', 'api design', 'microservice*', 'open source'],
  },
  {
    label: 'Web Development',
    terms: ['web development', 'frontend', 'front-end', 'backend', 'back-end', 'full-stack', 'full stack', 'react', 'next.js', 'typescript', 'javascript', 'node.js', 'html', 'css'],
  },
  {
    label: 'Mobile Development',
    terms: ['mobile app*', 'ios', 'android', 'swift', 'kotlin', 'flutter', 'react native'],
  },
  {
    label: 'Cloud Computing',
    terms: ['cloud computing', 'cloud architecture', 'cloud-native', 'aws', 'azure', 'google cloud', 'gcp', 'serverless'],
  },
  {
    label: 'DevOps',
    terms: ['devops', 'ci/cd', 'kubernetes', 'docker', 'infrastructure as code', 'terraform', 'site reliability', 'platform engineering', 'sre'],
  },
  {
    label: 'Cybersecurity',
    terms: ['cybersecurity', 'cyber security', 'infosec', 'zero trust', 'phishing', 'ransomware', 'vulnerability', 'data privacy', 'data protection', 'gdpr', 'soc 2'],
  },
  {
    label: 'Product Management',
    terms: ['product management', 'product manager*', 'product strategy', 'product-led', 'product led', 'roadmap*', 'product discovery', 'product-market fit', 'product market fit', 'pmf', 'product vision'],
  },
  {
    label: 'UX Design',
    terms: ['ux', 'user experience', 'usability', 'user research', 'wireframe*', 'prototype*', 'design thinking', 'service design', 'journey map*', 'accessibility', 'a11y', 'user testing'],
  },
  {
    label: 'Design',
    terms: ['ui design', 'visual design', 'graphic design', 'figma', 'typography', 'design system*', 'brand design'],
  },
  {
    label: 'Marketing',
    terms: ['marketing', 'digital marketing', 'demand generation', 'demand gen', 'campaign*', 'go-to-market', 'go to market', 'gtm', 'brand awareness', 'market positioning'],
  },
  {
    label: 'Content Strategy',
    terms: ['content strategy', 'content marketing', 'storytelling', 'copywriting', 'newsletter*', 'thought leadership', 'personal brand*', 'content creation'],
  },
  {
    label: 'SEO',
    terms: ['seo', 'search engine optimization', 'keyword research', 'backlink*', 'organic traffic', 'search visibility'],
  },
  {
    label: 'Social Media',
    terms: ['social media', 'community building', 'community management', 'creator economy', 'influencer*', 'linkedin growth', 'social strategy'],
  },
  {
    label: 'Sales',
    terms: ['sales', 'selling', 'b2b sales', 'sales pipeline', 'prospecting', 'cold email', 'cold outreach', 'negotiation', 'quota', 'account executive', 'sdr', 'bdr', 'crm', 'salesforce', 'discovery call*'],
  },
  {
    label: 'Customer Success',
    terms: ['customer success', 'customer experience', 'customer support', 'account management', 'churn', 'net promoter', 'nps', 'customer journey'],
  },
  {
    label: 'Growth',
    terms: ['growth marketing', 'growth hacking', 'growth strategy', 'a/b test*', 'ab testing', 'experimentation', 'conversion rate', 'activation funnel', 'user acquisition', 'product growth', 'growth loops'],
  },
  {
    label: 'SaaS',
    terms: ['saas', 'software as a service', 'subscription', 'arr', 'mrr', 'net revenue retention', 'nrr', 'annual recurring revenue', 'recurring revenue'],
  },
  {
    label: 'Startups',
    terms: ['startup*', 'founder*', 'bootstrapping', 'bootstrapped', 'seed round', 'series a', 'venture-backed', 'entrepreneurship', 'entrepreneur*', 'early-stage'],
  },
  {
    label: 'Venture Capital',
    terms: ['venture capital', 'vc', 'fundraising', 'fundraise*', 'investor*', 'term sheet', 'cap table', 'valuation', 'angel investor*', 'pitch deck'],
  },
  {
    label: 'Finance',
    terms: ['finance', 'financial', 'accounting', 'profitability', 'cash flow', 'budgeting', 'forecasting', 'financial modeling', 'cfo'],
  },
  {
    label: 'Fintech',
    terms: ['fintech', 'payments', 'banking', 'lending', 'neobank', 'financial technology', 'embedded finance'],
  },
  {
    label: 'Blockchain & Web3',
    terms: ['blockchain', 'web3', 'crypto', 'cryptocurrency', 'smart contract*', 'defi', 'nft*', 'tokenomics'],
  },
  {
    label: 'Leadership',
    terms: ['leadership', 'leader*', 'people management', 'engineering management', 'management skills', 'managing teams', 'executive', 'executives', 'c-suite', 'coaching', 'mentoring', 'mentorship', 'first-time manager*'],
  },
  {
    label: 'Hiring & Recruiting',
    terms: ['hiring', 'recruiting', 'recruitment', 'talent acquisition', 'interview*', 'candidate*', 'job opening*', 'employer brand*', 'talent strategy'],
  },
  {
    label: 'Career Growth',
    terms: ['career growth', 'career development', 'career advice', 'career', 'promotion', 'personal development', 'professional development', 'upskilling', 'reskilling', 'career path', 'career change', 'career pivot'],
  },
  {
    label: 'Job Search',
    terms: ['job search', 'job hunting', 'resume*', 'cover letter', 'laid off', 'layoff*', 'open to work', 'job interview*', 'job application*'],
  },
  {
    label: 'Remote Work',
    terms: ['remote work', 'remote team*', 'work from home', 'hybrid work', 'distributed team*', 'async', 'digital nomad*', 'remote-first', 'hybrid schedule'],
  },
  {
    label: 'Productivity',
    terms: ['productivity', 'time management', 'deep work', 'habit*', 'workflow*', 'automation', 'no-code', 'low-code', 'second brain', 'personal knowledge management', 'task management'],
  },
  {
    label: 'Future of Work',
    terms: ['future of work', 'quiet quitting', 'four-day week', '4-day week', 'employee engagement', 'workplace culture', 'employee experience', 'return to office', 'rto', 'workplace flexibility', 'talent retention'],
  },
  {
    label: 'Diversity & Inclusion',
    terms: ['diversity', 'equity', 'inclusion', 'dei', 'belonging', 'unconscious bias', 'neurodiversity', 'women in tech', 'inclusive leadership'],
  },
  {
    label: 'Wellbeing',
    terms: ['mental health', 'wellbeing', 'well-being', 'workplace wellness', 'mindfulness', 'work-life balance', 'work life balance', 'burnout', 'resilience', 'self-care'],
  },
  {
    label: 'Communication',
    terms: ['communication', 'public speaking', 'presentation*', 'persuasion', 'active listening', 'business writing', 'email etiquette', 'difficult conversations'],
  },
  {
    label: 'Strategy',
    terms: ['strategy', 'strategic planning', 'competitive advantage', 'business strategy', 'okr*', 'decision making', 'decision-making', 'first principles', 'strategic thinking'],
  },
  {
    label: 'Innovation',
    terms: ['innovation', 'creativity', 'creative thinking', 'ideation', 'brainstorming', 'design sprint*', 'innovative'],
  },
  {
    label: 'Consulting',
    terms: ['consulting', 'consultant*', 'case study', 'case interview', 'mckinsey', 'bain', 'bcg', 'deloitte', 'management consulting'],
  },
  {
    label: 'Economics',
    terms: ['economics', 'economy', 'inflation', 'interest rate*', 'recession', 'gdp', 'labor market', 'job market', 'economic outlook'],
  },
  {
    label: 'Sustainability',
    terms: ['sustainability', 'climate change', 'climate tech', 'renewable energy', 'net zero', 'carbon', 'esg', 'circular economy', 'green energy', 'decarbonization'],
  },
  {
    label: 'Healthcare',
    terms: ['healthcare', 'health tech', 'healthtech', 'digital health', 'patient*', 'clinical', 'biotech', 'medtech', 'pharma*', 'healthcare innovation'],
  },
  {
    label: 'Education',
    terms: ['education', 'edtech', 'learning and development', 'l&d', 'teaching', 'teacher*', 'curriculum', 'online learning', 'higher education', 'student*'],
  },
  {
    label: 'E-commerce',
    terms: ['ecommerce', 'e-commerce', 'retail', 'd2c', 'dtc', 'marketplace', 'shopify', 'online shopping', 'retail media'],
  },
  {
    label: 'Real Estate',
    terms: ['real estate', 'proptech', 'housing', 'mortgage*', 'commercial real estate', 'property market'],
  },
  {
    label: 'Legal',
    terms: ['legal', 'lawyer*', 'law firm', 'contract review', 'intellectual property', 'litigation', 'regulation', 'regulatory'],
  },
  {
    label: 'B2B',
    terms: ['b2b', 'enterprise sales', 'enterprise software', 'account-based marketing', 'abm', 'business development', 'strategic partnerships'],
  },
  {
    label: 'Agile',
    terms: ['agile', 'scrum', 'kanban', 'sprint planning', 'standup', 'retrospective', 'project management', 'pmp', 'stakeholder management'],
  },
  {
    label: 'Networking',
    terms: ['networking', 'personal branding', 'relationship building', 'warm intro*', 'referral*', 'professional network'],
  },
  {
    label: 'Freelancing',
    terms: ['freelancing', 'freelancer*', 'solopreneur*', 'gig economy', 'upwork', 'fiverr', 'independent consultant*'],
  },
  {
    label: 'Web3',
    terms: ['daos', 'decentralized', 'web 3'],
  },
];

const STOPWORDS = new Set(
  `a about above after again against all am an and any are aren't as at be because been before being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves also just get got like really one two three us via etc across every many much make made makes making take taking took see seen say said says going go goes went want wants wanted need needs needed know knows knew think thinks thought thing things way ways day days week weeks month months year years today yesterday tomorrow now new good great best better big small first last next still even ever never always often sometimes people person everyone someone anyone something anything everything nothing lot lots bit little lot's able may might must shall will can could should would`
    .split(/\s+/)
    .filter(Boolean),
);

/** Words that show up in nearly every LinkedIn post and make poor tags. */
const GENERIC = new Set(
  `post posts posted posting share shares shared sharing comment comments commented repost reposts follow follows following follower followers like likes liked connect connection connections message messages send sent click link links read reads reading write writes written author article story stories today yesterday tomorrow time times year years week weeks month months day days new now here more most much many very really truly super excited excitedly happy proud grateful thrilled honored humbled delighted pleased glad announce announces announced announcing announcement news update updates updated updating thank thanks thanking grateful welcome back check checks checking look looks looking looked forward hope hopes hoping learn learns learning learned lesson lessons experience experiences insight insights perspective perspectives thought thoughts idea ideas point points tip tips advice step steps way ways thing things people person everyone someone anyone something anything everything nothing work works working worked job jobs role roles team teams company companies business businesses organization organizations world life lives question questions answer answers discussion discussions conversation conversations topic topics talk talks talking say says said mention mentioned call calls called let lets join joins joined joining try tries tried trying start starts started starting help helps helped helping keep keeps kept continue continues continued show shows showed shown bring brings brought use uses used using useful important key big small great good best better make makes made making take takes took taken give gives gave given find finds found need needs needed want wants wanted know knows knew think thinks thought feel feels felt look looks looked go goes went going come comes came get gets got getting put puts set sets turn turns turning based data`
    .split(/\s+/)
    .filter(Boolean),
);

const ACRONYMS: Record<string, string> = {
  ai: 'AI',
  ml: 'ML',
  llm: 'LLM',
  llms: 'LLMs',
  saas: 'SaaS',
  b2b: 'B2B',
  b2c: 'B2C',
  sql: 'SQL',
  ux: 'UX',
  ui: 'UI',
  seo: 'SEO',
  api: 'API',
  apis: 'APIs',
  aws: 'AWS',
  gcp: 'GCP',
  rag: 'RAG',
  mlops: 'MLOps',
  devops: 'DevOps',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  pytorch: 'PyTorch',
  tensorflow: 'TensorFlow',
  figma: 'Figma',
  linkedin: 'LinkedIn',
  gpt: 'GPT',
  chatgpt: 'ChatGPT',
  openai: 'OpenAI',
  web3: 'Web3',
  kubernetes: 'Kubernetes',
  docker: 'Docker',
  react: 'React',
  'node.js': 'Node.js',
  ios: 'iOS',
  'product-market': 'Product-Market',
  'go-to-market': 'Go-to-Market',
  'e-commerce': 'E-commerce',
  'work-life': 'Work-Life',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Compile a lexicon term to a Unicode-aware, boundary-safe regex. */
export function termToRegExp(term: string): RegExp {
  const wildcard = term.endsWith('*');
  const core = wildcard ? term.slice(0, -1) : term;
  let pattern = escapeRegExp(core).replace(/\s+/g, '[\\s-]+');
  // Allow a trailing plural "s" for plain terms like "roadmap" -> "roadmaps".
  if (!wildcard && /[a-z0-9]$/i.test(core)) pattern += '(?:s|es)?';
  if (wildcard) pattern += '[\\p{L}\\p{N}]*';
  // "+" endings (c++) shouldn't require a boundary after the plus signs.
  const trailingBoundary = core.endsWith('+') ? '' : '(?![\\p{L}\\p{N}])';
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}${trailingBoundary}`, 'giu');
}

interface CompiledTopic {
  label: string;
  regexes: RegExp[];
  weight: number;
}

const COMPILED_TOPICS: CompiledTopic[] = TOPICS.map((topic) => ({
  label: topic.label,
  weight: topic.weight ?? 1,
  regexes: topic.terms.map(termToRegExp),
}));

const HASHTAG_RE = /(^|[\s([{"'“])#([\p{L}\p{N}_]{2,40})/gu;

export function humanizeHashtag(raw: string): string {
  // Keep known acronyms intact — e.g. #SaaS and #DevOps must not split into "Saa S" / "Dev Ops".
  const known = ACRONYMS[raw.toLowerCase()];
  if (known) return known;
  const cleaned = raw
    .replace(/_/g, ' ')
    .replace(/([\p{Ll}\p{N}])([\p{Lu}])/gu, '$1 $2')
    .replace(/([\p{Lu}]+)([\p{Lu}][\p{Ll}])/gu, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  return titleCase(cleaned);
}

export function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (ACRONYMS[lower]) return ACRONYMS[lower];
      // Keep internal capitals in camel-case words (e.g. "OpenAI", "dbt" is handled by acronyms).
      if (/[a-z][A-Z]/.test(word)) return word;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

interface Field {
  text: string;
  weight: number;
  primary: boolean;
  role: 'text' | 'ocr' | 'note' | 'comment';
}

export interface TagInput {
  text?: string;
  note?: string;
  comment?: string;
  ocrText?: string;
}

/** Count regex matches without overlapping. */
function countMatches(text: string, re: RegExp): number {
  re.lastIndex = 0;
  let count = 0;
  while (re.exec(text)) {
    count += 1;
    if (count >= 8) break;
    if (re.lastIndex === 0) break;
  }
  re.lastIndex = 0;
  return count;
}

interface KeywordCandidate {
  label: string;
  score: number;
  kind: 'bigram' | 'unigram';
}

function cleanToken(raw: string): string {
  return raw.toLowerCase().replace(/[’']s$/u, '').replace(/[’']/g, "'");
}

function isUsefulToken(token: string): boolean {
  if (token.length < 3) return false;
  if (/^\d+$/u.test(token)) return false;
  if (STOPWORDS.has(token) || GENERIC.has(token)) return false;
  return true;
}

function extractKeywords(fields: Field[], exclude: Set<string>): KeywordCandidate[] {
  const uni = new Map<string, number>();
  const bi = new Map<string, number>();
  const uniSurface = new Map<string, string>();
  const biSurface = new Map<string, string>();

  for (const field of fields) {
    const segments = field.text.split(/[\n\r.!?•|;:()[\]{}]+/u);
    for (const segment of segments) {
      const rawTokens = segment.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? [];
      const tokens: string[] = [];
      for (const raw of rawTokens) {
        const token = cleanToken(raw.replace(/[.-]+$/u, ''));
        if (!isUsefulToken(token)) {
          tokens.push('');
          continue;
        }
        tokens.push(token);
        uni.set(token, (uni.get(token) ?? 0) + (field.primary ? 1 : 0.7));
        if (!uniSurface.has(token)) uniSurface.set(token, raw.replace(/[.,;:]+$/u, ''));
      }
      // Adjacent bigrams only; sentence boundaries and stopwords break phrases.
      for (let i = 0; i < tokens.length - 1; i += 1) {
        const a = tokens[i];
        const b = tokens[i + 1];
        if (!a || !b) continue;
        if (a.length > 22 || b.length > 22) continue;
        const key = `${a} ${b}`;
        bi.set(key, (bi.get(key) ?? 0) + (field.primary ? 1 : 0.7));
        if (!biSurface.has(key)) biSurface.set(key, `${rawTokens[i]} ${rawTokens[i + 1]}`.replace(/[.,;:]+$/u, ''));
      }
    }
  }

  const candidates: KeywordCandidate[] = [];
  for (const [key, count] of bi) {
    if (count < 2) continue;
    const [a, b] = key.split(' ');
    // Single-occurrence side words shouldn't anchor a tag; both words must recur or the phrase must be very frequent.
    if ((uni.get(a) ?? 0) < 2 || (uni.get(b) ?? 0) < 2) {
      if (count < 2.5) continue;
    }
    const label = titleCase(key);
    if (exclude.has(label.toLowerCase())) continue;
    candidates.push({ label, score: count * 2 + Math.min(6, (a.length + b.length) * 0.12), kind: 'bigram' });
  }
  candidates.sort((a, b) => b.score - a.score);
  const topBigrams = candidates.filter((c) => c.kind === 'bigram').slice(0, 4);
  const usedWords = new Set<string>();
  for (const c of topBigrams) {
    for (const w of c.label.toLowerCase().split(' ')) usedWords.add(w);
  }

  const single: KeywordCandidate[] = [];
  for (const [token, count] of uni) {
    if (count < 3.5) continue;
    if (token.length < 5) continue;
    if (usedWords.has(token)) continue;
    // Skip words that look like a topic we already excluded/selected.
    const label = ACRONYMS[token] ?? titleCase(token);
    if (exclude.has(label.toLowerCase()) || exclude.has(token)) continue;
    single.push({ label: ACRONYMS[token] ? label : titleCase(uniSurface.get(token) ?? token), score: count * 1.35 + Math.min(3, token.length * 0.1), kind: 'unigram' });
  }
  single.sort((a, b) => b.score - a.score);
  return [...topBigrams, ...single.slice(0, 3)];
}

function uniqueTagLabel(label: string): string {
  return label.replace(/^#+/, '').replace(/\s+/g, ' ').trim();
}

export function generateAutoTags(input: TagInput, maxTags = 7): AutoTag[] {
  const allFields: Field[] = [
    { text: input.text ?? '', weight: 1, primary: true, role: 'text' },
    { text: input.ocrText ?? '', weight: 1.05, primary: true, role: 'ocr' },
    { text: input.note ?? '', weight: 1.15, primary: false, role: 'note' },
    { text: input.comment ?? '', weight: 1.1, primary: false, role: 'comment' },
  ];
  const fields = allFields.filter((f) => f.text.trim().length > 0);

  const tags: AutoTag[] = [];
  const seen = new Set<string>();
  const add = (label: string, score: number, source: TagSource) => {
    const clean = uniqueTagLabel(label);
    if (!clean) return false;
    const key = clean.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    tags.push({ label: clean, score: Math.round(Math.min(0.99, score) * 100) / 100, source });
    return true;
  };

  if (fields.length === 0) return tags;

  // 1. Explicit hashtags.
  const hashtags: string[] = [];
  for (const field of fields) {
    HASHTAG_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = HASHTAG_RE.exec(field.text))) {
      const label = humanizeHashtag(match[2]);
      if (label.length >= 2 && !/^\d+$/.test(label)) hashtags.push(label);
      if (hashtags.length >= 12) break;
    }
  }
  for (const label of hashtags.slice(0, 2)) add(label, 0.97, 'hashtag');

  // 2. Topic lexicon. Track whether a topic came only from screenshot OCR.
  const topicMatches: { label: string; raw: number; inPrimary: boolean; inOcr: boolean }[] = [];
  for (const topic of COMPILED_TOPICS) {
    let raw = 0;
    let inPrimary = false;
    let inOcr = false;
    for (const field of fields) {
      let hits = 0;
      for (const re of topic.regexes) hits += countMatches(field.text, re);
      if (hits > 0) {
        raw += hits * field.weight;
        // Only the OCR field marks a hit as screenshot-only; post text, notes and
        // comments all count as primary (non-OCR) evidence.
        if (field.role === 'ocr') inOcr = true;
        else inPrimary = true;
      }
    }
    if (raw > 0) {
      topicMatches.push({ label: topic.label, raw: raw * topic.weight, inPrimary, inOcr });
    }
  }
  topicMatches.sort((a, b) => b.raw - a.raw || a.label.localeCompare(b.label));

  const topicBudget = Math.max(0, Math.min(5, maxTags - tags.length));
  const selectedTopics = topicMatches.slice(0, topicBudget);
  for (const match of selectedTopics) {
    const source: TagSource = !match.inPrimary && match.inOcr ? 'ocr' : 'topic';
    const ocrBoost = match.inOcr ? 0.03 : 0;
    add(match.label, 0.62 + Math.min(0.3, match.raw * 0.07) + ocrBoost, source);
  }

  // 3. Repeated keyphrases, only when there's room.
  const remaining = maxTags - tags.length;
  if (remaining > 0) {
    const exclude = new Set<string>();
    for (const t of tags) {
      exclude.add(t.label.toLowerCase());
      for (const w of t.label.toLowerCase().split(/[\s&/-]+/)) exclude.add(w);
    }
    const keywords = extractKeywords(fields, exclude);
    const keywordBudget = Math.min(remaining, tags.length < 3 ? 2 : 1);
    let added = 0;
    for (const kw of keywords) {
      if (added >= keywordBudget) break;
      if (add(kw.label, kw.kind === 'bigram' ? 0.72 : 0.65, 'keyword')) added += 1;
    }
  }

  return tags.slice(0, maxTags);
}

/** Deduplicate tags case-insensitively, preferring manual labels over auto labels. */
export function mergeTagLists(...lists: { label: string }[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const tag of list) {
      const label = uniqueTagLabel(tag.label);
      const key = label.toLowerCase();
      if (!label || seen.has(key)) continue;
      seen.add(key);
      out.push(label);
    }
  }
  return out;
}

/** All visible tags for an item: manual first, then auto, then AI, minus dismissed. */
export function effectiveTags(item: Pick<SavedItem, 'manualTags' | 'autoTags' | 'aiTags' | 'dismissedTags'>): string[] {
  const dismissed = new Set((item.dismissedTags ?? []).map((t) => t.toLowerCase()));
  return mergeTagLists(
    (item.manualTags ?? []).map((label) => ({ label })),
    (item.autoTags ?? []).filter((t) => !dismissed.has(t.label.toLowerCase())),
    (item.aiTags ?? []).filter((t) => !dismissed.has(t.label.toLowerCase())),
  );
}

export interface TagEntry {
  label: string;
  source: 'manual' | TagSource;
}

/** Visible tags with their provenance, for rendering sparkles / AI styling in the UI. */
export function tagEntries(item: Pick<SavedItem, 'manualTags' | 'autoTags' | 'aiTags' | 'dismissedTags'>): TagEntry[] {
  const dismissed = new Set((item.dismissedTags ?? []).map((t) => t.toLowerCase()));
  const seen = new Set<string>();
  const out: TagEntry[] = [];
  const push = (rawLabel: string, source: TagEntry['source']) => {
    const label = uniqueTagLabel(rawLabel);
    const key = label.toLowerCase();
    if (!label || seen.has(key) || dismissed.has(key)) return;
    seen.add(key);
    out.push({ label, source });
  };
  for (const label of item.manualTags ?? []) push(label, 'manual');
  for (const tag of item.autoTags ?? []) push(tag.label, tag.source);
  for (const tag of item.aiTags ?? []) push(tag.label, 'ai');
  return out;
}

/** Normalize a user-entered tag: trim, strip leading #, collapse spaces, limit length. */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 32);
}

/** Recompute local auto tags for an item (OCR text included). */
export function autoTagsForItem(item: Pick<SavedItem, 'text' | 'note' | 'comment' | 'ocr'>): AutoTag[] {
  return generateAutoTags({
    text: item.text,
    note: item.note,
    comment: item.comment,
    ocrText: item.ocr?.status === 'done' ? item.ocr.text : '',
  });
}
