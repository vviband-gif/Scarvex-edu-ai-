/**
 * Centralized SEO Configuration, Public Route Registry, Blog Content & JSON-LD Schema Builder
 * Shared across the React SPA and the Express server (pure TypeScript, zero Node/DOM globals).
 */

export const SEO_SITE = {
  brandName: 'SCARVEX EDU AI',
  parentBrand: 'SCARVEX LABS',
  creatorName: 'Vignesh',
  canonicalOrigin: 'https://scarvexeduai.ai.studio',
  verificationFile: 'google622f7ba27dcfa963.html',
  defaultImagePath: '/og-image.jpg',
  logoPath: '/logo.png',
  logoWebpPath: '/logo.webp',
  organizationDescription: 'Adaptive AI learning platform for students.',
  locale: 'en_US',
  twitterCard: 'summary_large_image',
  lastUpdated: '2026-12-22',
  socialUrls: [
    'https://www.instagram.com/scarvex.labs/',
    'https://www.instagram.com/vigneshfx08/',
  ] as const,
  ids: {
    organization: 'https://scarvexeduai.ai.studio/#organization',
    logo: 'https://scarvexeduai.ai.studio/#logo',
    creator: 'https://scarvexeduai.ai.studio/#creator',
    website: 'https://scarvexeduai.ai.studio/#website',
    software: 'https://scarvexeduai.ai.studio/#software',
  },
} as const;

export type PublicSeoPageId =
  | 'home'
  | 'about'
  | 'features'
  | 'ai-study-assistant'
  | 'ai-3d-learning-lab'
  | 'student-tools'
  | 'teacher-solutions'
  | 'institution-solutions'
  | 'faq'
  | 'contact'
  | 'blog'
  | 'privacy-policy'
  | 'terms'
  | 'refund-policy';

export interface SeoSectionBlock {
  heading: string;
  body: string[];
  bullets?: string[];
}

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoBlogArticle {
  slug: string;
  path: string;
  title: string;
  metaTitle: string;
  description: string;
  keywords: string[];
  category: string;
  author: string;
  publishedDate: string;
  updatedDate: string;
  readingTime: string;
  excerpt: string;
  sections: SeoSectionBlock[];
  relatedPaths: string[];
}

export interface SeoPageConfig {
  id: PublicSeoPageId;
  path: string;
  label: string;
  title: string;
  description: string;
  keywords: string[];
  priority: string;
  changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  noindex?: boolean;
  h1: string;
  subtitle: string;
  breadcrumbLabel: string;
  sections: SeoSectionBlock[];
  faqs?: SeoFaqItem[];
  relatedPaths: string[];
  ctaLabel?: string;
}

export const SEO_FAQS: SeoFaqItem[] = [
  {
    question: 'What is SCARVEX EDU AI?',
    answer:
      'SCARVEX EDU AI is an adaptive AI learning platform built by Vignesh under SCARVEX LABS. It combines a multimodal AI study assistant, PDF workspace, exam paper grading tools, spaced-repetition flashcards, quizzes, coding assistant, focus tools, live classrooms, and an interactive 3D learning lab in one web application.',
  },
  {
    question: 'Who created SCARVEX EDU AI?',
    answer:
      'SCARVEX EDU AI was created and developed by Vignesh under the SCARVEX LABS brand. Official updates are published on Instagram at @scarvex.labs and @vigneshfx08.',
  },
  {
    question: 'Which devices support SCARVEX EDU AI?',
    answer:
      'SCARVEX EDU AI runs directly in modern web browsers on desktop computers (including Windows), tablets, Android phones, and iPhones as a responsive Progressive Web App (PWA) with offline flashcard and study support.',
  },
  {
    question: 'Is SCARVEX EDU AI designed for both students and teachers?',
    answer:
      'Yes. Students and teachers have separate dedicated portals. Students use the AI tutor, 3D lab, notes, flashcards, quizzes, and focus timer, while teachers can host live classrooms, organize lesson notebooks, build quizzes, and review exam papers with structured feedback.',
  },
  {
    question: 'How does SCARVEX EDU AI handle student privacy and child safety?',
    answer:
      'Optional analytics stay disabled by default until explicitly enabled by an adult user, and analytics remain turned off for minor accounts. Private dashboards, admin controls, and certificate verification pages are excluded from search engine indexing.',
  },
  {
    question: 'Should AI answers in SCARVEX EDU AI be verified?',
    answer:
      'Yes. Like all generative AI study tools, responses from the AI tutor, quiz builder, and paper evaluation helpers should be treated as learning support and cross-checked with textbooks, teachers, or official syllabi for high-stakes exams.',
  },
  {
    question: 'How does the interactive 3D learning lab work?',
    answer:
      'The 3D learning lab provides browser-based interactive science and engineering models with rotate, zoom, pan, and component inspection tools. When WebGL is unavailable on a device, SCARVEX EDU AI automatically falls back to an interactive 2D blueprint view.',
  },
];

export const SEO_BLOG_ARTICLES: SeoBlogArticle[] = [
  {
    slug: 'what-is-scarvex-edu-ai',
    path: '/blog/what-is-scarvex-edu-ai',
    title: 'What Is SCARVEX EDU AI? Inside the Adaptive AI Learning Platform',
    metaTitle: 'What Is SCARVEX EDU AI? | AI Learning Platform Guide',
    description:
      'Learn what SCARVEX EDU AI is, how it helps students and teachers study smarter, and how its AI tutor, 3D lab, and productivity tools work together.',
    keywords: [
      'SCARVEX EDU AI',
      'AI learning platform',
      'AI educational platform',
      'SCARVEX LABS',
      'Vignesh',
    ],
    category: 'Platform Guide',
    author: 'Vignesh',
    publishedDate: '2026-12-21',
    updatedDate: '2026-12-21',
    readingTime: '5 min read',
    excerpt:
      'An honest overview of the tools inside SCARVEX EDU AI—from PDF study tutoring and quizzes to live classrooms and browser-based 3D experiments.',
    sections: [
      {
        heading: 'One unified workspace for studying and teaching',
        body: [
          'Students frequently juggle separate apps for notes, flashcards, PDF readers, focus timers, coding practice, and AI chat. SCARVEX EDU AI brings those core academic workflows into a single distraction-free black-and-white web workspace built by Vignesh under SCARVEX LABS.',
          'Rather than replacing textbooks or classroom educators, the platform is designed to reinforce understanding through active recall, step-by-step tutoring, and visual exploration.',
        ],
      },
      {
        heading: 'Core capabilities available inside the platform',
        body: ['Every module in SCARVEX EDU AI maps to a concrete learning or teaching task:'],
        bullets: [
          'AI Study Assistant with text tutoring, PDF-grounded Q&A, coding guidance, and voice tutoring.',
          'Interactive 3D Learning Lab for exploring science, engineering, and robotics models with an automatic 2D blueprint fallback when WebGL is limited.',
          'Study Hub combining smart notes, spaced-repetition flashcards, randomized quizzes, and focus timers.',
          'Educator tools including live classrooms in SCARVEX Connect, structured lesson notebooks, and exam paper evaluation workflows.',
          'Progressive Web App (PWA) install support across modern desktop, Windows, Android, and mobile browsers.',
        ],
      },
      {
        heading: 'Built with transparency and privacy first',
        body: [
          'SCARVEX EDU AI separates private student dashboards and account data from public information pages. Search engines can discover documentation and educational guides without indexing private student records.',
          'AI-generated explanations are clearly framed as assistive tools, encouraging learners to verify important exam answers against official coursework.',
        ],
      },
    ],
    relatedPaths: ['/features', '/ai-study-assistant', '/ai-3d-learning-lab', '/about'],
  },
  {
    slug: 'ai-study-assistant-guide-for-students',
    path: '/blog/ai-study-assistant-guide-for-students',
    title: 'How to Use an AI Study Assistant Effectively Without Skipping Real Learning',
    metaTitle: 'AI Study Assistant Guide for Students | SCARVEX EDU AI',
    description:
      'Practical study habits for using an AI study assistant, PDF tutor, flashcards, and quizzes to build real exam retention instead of passive copying.',
    keywords: [
      'AI study assistant',
      'AI homework assistant',
      'AI study assistant for school students',
      'AI tools for students',
    ],
    category: 'Study Strategy',
    author: 'Vignesh',
    publishedDate: '2026-12-21',
    updatedDate: '2026-12-21',
    readingTime: '6 min read',
    excerpt:
      'Turn AI tutoring into active recall with five repeatable habits covering PDF questions, error analysis, spaced repetition, and focused review blocks.',
    sections: [
      {
        heading: 'Ask for hints before asking for final answers',
        body: [
          'The biggest mistake students make with AI homework tools is requesting the completed solution immediately. Reading a polished answer creates an illusion of mastery that disappears during exams.',
          'Start by pasting your own attempt and asking the AI study assistant to identify the first step where your reasoning drifted.',
        ],
      },
      {
        heading: 'Ground explanations in your actual PDFs and notes',
        body: [
          'Generic answers often cover material outside your syllabus. Uploading chapter PDFs into the SCARVEX PDF Workspace lets you ask targeted questions anchored to specific pages and convert difficult paragraphs into structured notes, flashcards, and practice quizzes.',
        ],
      },
      {
        heading: 'Close every session with active recall',
        body: [
          'Follow every tutoring chat with a short retrieval check:',
        ],
        bullets: [
          'Write a three-sentence summary from memory before checking your notes.',
          'Generate five quiz questions covering definitions, edge cases, and applications.',
          'Convert missed concepts into spaced-repetition flashcards for next-day review.',
          'Log the session inside Focus Mode to protect uninterrupted study blocks.',
        ],
      },
    ],
    relatedPaths: ['/ai-study-assistant', '/student-tools', '/blog/responsible-ai-in-education'],
  },
  {
    slug: 'interactive-3d-learning-experiments-science',
    path: '/blog/interactive-3d-learning-experiments-science',
    title: 'Interactive 3D Learning Experiments: Visualizing Science Beyond Flat Diagrams',
    metaTitle: 'Interactive 3D Learning Experiments | SCARVEX EDU AI',
    description:
      'Explore how browser-based 3D learning labs help students understand physics, chemistry, biology, robotics, and circuits through hands-on inspection.',
    keywords: [
      'AI 3D learning lab',
      'Interactive 3D learning experiments',
      'Interactive AI education',
      'digital learning platform',
    ],
    category: '3D Learning',
    author: 'Vignesh',
    publishedDate: '2026-12-21',
    updatedDate: '2026-12-21',
    readingTime: '5 min read',
    excerpt:
      'Why rotating, zooming, and inspecting models helps learners connect abstract textbook formulas to spatial structure—even on mobile browsers.',
    sections: [
      {
        heading: 'Why spatial inspection improves comprehension',
        body: [
          'Many science and engineering concepts—atomic shells, planetary orbits, molecular bonds, robotic joints, and electric circuits—are inherently three-dimensional. Flat textbook diagrams force students to mentally rotate structures while simultaneously memorizing formulas.',
          'Interactive 3D labs allow learners to rotate, zoom, pan, and isolate components directly inside the browser so spatial relationships become intuitive.',
        ],
      },
      {
        heading: 'Designed for real classroom hardware',
        body: [
          'Not every student device has a powerful GPU. SCARVEX EDU AI manages WebGL context slots carefully and provides a clean 2D blueprint fallback view whenever WebGL cannot initialize, keeping lessons accessible across budget smartphones, older laptops, and restricted school browsers.',
        ],
      },
      {
        heading: 'Pairing labs with practical reports and quizzes',
        body: [
          'Visual exploration works best when followed by reflection. Students can document observations, check component roles, and test their understanding immediately using quizzes and flashcards inside the same platform.',
        ],
      },
    ],
    relatedPaths: ['/ai-3d-learning-lab', '/features', '/teacher-solutions'],
  },
  {
    slug: 'responsible-ai-in-education',
    path: '/blog/responsible-ai-in-education',
    title: 'Responsible AI in Education: Privacy, Accuracy, and Student Safety Principles',
    metaTitle: 'Responsible AI in Education | SCARVEX EDU AI',
    description:
      'How educational AI platforms should approach student privacy, honest AI disclaimers, minor safety protections, and academic integrity.',
    keywords: [
      'responsible AI in education',
      'AI education technology',
      'student data privacy',
      'AI educational platform',
    ],
    category: 'AI Ethics & Safety',
    author: 'Vignesh',
    publishedDate: '2026-12-21',
    updatedDate: '2026-12-21',
    readingTime: '5 min read',
    excerpt:
      'Key standards for building trustworthy educational AI: transparent limitations, opt-in analytics, minor safeguards, and human-in-the-loop grading.',
    sections: [
      {
        heading: 'Be honest about what AI can and cannot verify',
        body: [
          'Educational software earns trust by being transparent. AI tutors can accelerate brainstorming, explain difficult steps in plain language, and propose practice problems—yet they can still make mistakes on ambiguous prompts or specialized syllabi.',
          'SCARVEX EDU AI reminds students and teachers to verify factual claims and exam rubric decisions rather than presenting AI output as infallible.',
        ],
      },
      {
        heading: 'Minimize data exposure and protect younger learners',
        body: [
          'Privacy should never depend on buried toggles:',
        ],
        bullets: [
          'Keep optional analytics off by default and strictly disabled for minor accounts.',
          'Exclude private student dashboards, admin consoles, and API routes from search indexing.',
          'Separate authentication flows for student and teacher portals.',
          'Follow clear consent, data export, and account deletion workflows aligned with India’s DPDP Act architecture.',
        ],
      },
    ],
    relatedPaths: ['/privacy-policy', '/terms', '/institution-solutions', '/faq'],
  },
  {
    slug: 'ai-tools-for-teachers-and-classrooms',
    path: '/blog/ai-tools-for-teachers-and-classrooms',
    title: 'Practical AI Tools for Teachers: Saving Prep Time While Keeping Human Feedback First',
    metaTitle: 'AI Tools for Teachers & Classrooms | SCARVEX EDU AI',
    description:
      'See how teachers use AI-powered lesson notebooks, live classroom sessions, quizzes, and structured paper grading workflows to focus on mentoring.',
    keywords: [
      'AI tools for teachers',
      'AI educational tools for teachers',
      'online learning platform for students',
      'digital learning platform',
    ],
    category: 'Educator Guide',
    author: 'Vignesh',
    publishedDate: '2026-12-21',
    updatedDate: '2026-12-21',
    readingTime: '5 min read',
    excerpt:
      'Workflows that reduce repetitive prep work—lesson outlines, practice quizzes, and rubric-guided paper reviews—while leaving final judgment with educators.',
    sections: [
      {
        heading: 'Streamline routine preparation',
        body: [
          'Teachers spend hours converting chapter notes into warm-up quizzes, visual prompts, and study summaries. Dedicated educator tools let instructors prepare grounded notebooks, randomized assessments, and interactive 3D demonstrations in one workspace.',
        ],
      },
      {
        heading: 'Human-reviewed exam paper assistance',
        body: [
          'SCARVEX Paper Correction helps organize structured rubric feedback, identify partial topic matches, and suggest study recommendations. Educators remain in control of final grades and qualitative mentorship.',
        ],
      },
      {
        heading: 'Run connected live sessions',
        body: [
          'SCARVEX Connect brings real-time classroom collaboration and messaging together with study resources so students can move seamlessly from live explanations to independent review.',
        ],
      },
    ],
    relatedPaths: ['/teacher-solutions', '/institution-solutions', '/features'],
  },
];

export const SEO_PAGES: Record<PublicSeoPageId, SeoPageConfig> = {
  home: {
    id: 'home',
    path: '/',
    label: 'Home',
    title: 'SCARVEX EDU AI — Adaptive AI Learning Platform for Students',
    description:
      'SCARVEX EDU AI is an adaptive AI learning platform featuring an AI study assistant, 3D learning lab, PDF tutor, flashcards, quizzes and educator tools.',
    keywords: [
      'SCARVEX EDU AI',
      'AI learning platform',
      'AI study assistant',
      'AI tools for students',
      'AI educational platform',
      'online student learning platform',
    ],
    priority: '1.0',
    changefreq: 'weekly',
    h1: 'SCARVEX EDU AI — Adaptive AI Learning Platform',
    subtitle:
      'Unified black-and-white learning ecosystem created by Vignesh under SCARVEX LABS for students, teachers, and institutions.',
    breadcrumbLabel: 'Home',
    sections: [
      {
        heading: 'All-in-One AI Study & Teaching Ecosystem',
        body: [
          'SCARVEX EDU AI unites an AI study assistant, voice tutor, PDF workspace, exam paper evaluation, coding assistant, flashcards, randomized quizzes, focus tools, live classrooms, and an interactive 3D learning lab inside a fast, distraction-free web application.',
        ],
      },
    ],
    relatedPaths: [
      '/features',
      '/ai-study-assistant',
      '/ai-3d-learning-lab',
      '/student-tools',
      '/teacher-solutions',
      '/blog',
    ],
  },
  features: {
    id: 'features',
    path: '/features',
    label: 'Features',
    title: 'Features | SCARVEX EDU AI — AI Study & Classroom Tools',
    description:
      'Explore SCARVEX EDU AI features including the AI study assistant, interactive 3D learning lab, PDF workspace, flashcards, quizzes, and live classrooms.',
    keywords: [
      'AI learning tools',
      'AI educational platform',
      'SCARVEX EDU AI features',
      'digital learning platform',
    ],
    priority: '0.9',
    changefreq: 'weekly',
    h1: 'SCARVEX EDU AI Platform Features',
    subtitle:
      'Every module is engineered to help students learn actively and help educators run smarter, better-organized classes.',
    breadcrumbLabel: 'Features',
    ctaLabel: 'Open SCARVEX Workspace',
    sections: [
      {
        heading: 'AI Tutoring & Grounded Study Assistance',
        body: [
          'Move beyond static chat with mode-specific assistance for conceptual tutoring, step-by-step homework guidance, PDF-grounded Q&A, language coaching, coding practice, and voice tutoring.',
        ],
        bullets: [
          'Multimodal AI Study Assistant with follow-up context.',
          'PDF Workspace for summarizing chapters and jumping to exact pages.',
          'Coding Assistant for debugging, syntax explanations, and practice.',
          'Structured Paper Correction tools with topic-match feedback.',
        ],
      },
      {
        heading: 'Interactive 3D Learning Lab & Virtual Experiments',
        body: [
          'Inspect scientific and engineering models right in the browser with rotate, zoom, pan, and component inspection. Devices without WebGL support gracefully receive an interactive 2D blueprint view.',
        ],
      },
      {
        heading: 'Retention, Focus & Productivity Suite',
        body: [
          'Turn passive reading into lasting mastery using spaced-repetition flashcards, randomized quiz engines, smart notes, Pomodoro focus timers, Study Mode locking, and offline-ready PWA caching.',
        ],
      },
      {
        heading: 'Educator & Live Classroom Tools',
        body: [
          'Dedicated teacher portal supporting live classroom sessions in SCARVEX Connect, collaborative whiteboards, shared notebooks, assessments, and institutional admin controls.',
        ],
      },
    ],
    relatedPaths: ['/ai-study-assistant', '/ai-3d-learning-lab', '/student-tools', '/teacher-solutions'],
  },
  'ai-study-assistant': {
    id: 'ai-study-assistant',
    path: '/ai-study-assistant',
    label: 'AI Study Assistant',
    title: 'AI Study Assistant for Students | SCARVEX EDU AI',
    description:
      'Study smarter with the SCARVEX EDU AI study assistant—offering step-by-step explanations, PDF tutoring, voice tutor sessions, and coding guidance.',
    keywords: [
      'AI study assistant',
      'AI homework assistant',
      'AI study assistant for school students',
      'AI-powered educational platform',
    ],
    priority: '0.9',
    changefreq: 'weekly',
    h1: 'AI Study Assistant for Clearer, Faster Learning',
    subtitle:
      'Ask questions, upload study PDFs, practice with a voice tutor, and convert difficult topics into notes, flashcards, and quizzes.',
    breadcrumbLabel: 'AI Study Assistant',
    ctaLabel: 'Launch AI Study Assistant',
    sections: [
      {
        heading: 'Designed for Active Understanding',
        body: [
          'The SCARVEX AI Study Assistant breaks complex school and college topics into clear, structured steps instead of dumping raw walls of text.',
          'Switch seamlessly between general tutoring, PDF-grounded Q&A, language coaching, interview prep, and coding explanations.',
        ],
      },
      {
        heading: 'PDF-to-Quiz and Note Workflows',
        body: [
          'Upload chapter documents to ask targeted questions, extract revision notes, build spaced-repetition flashcard decks, and generate randomized practice quizzes inside one continuous workflow.',
        ],
      },
      {
        heading: 'Honest AI Guidance',
        body: [
          'SCARVEX EDU AI clearly treats AI output as study assistance. Learners are encouraged to cross-check high-stakes exam facts with official textbooks and teachers.',
        ],
      },
    ],
    relatedPaths: ['/student-tools', '/features', '/blog/ai-study-assistant-guide-for-students'],
  },
  'ai-3d-learning-lab': {
    id: 'ai-3d-learning-lab',
    path: '/ai-3d-learning-lab',
    label: '3D Learning Lab',
    title: 'Interactive AI 3D Learning Lab | SCARVEX EDU AI',
    description:
      'Explore interactive 3D learning experiments in science, robotics, and engineering directly in your browser with SCARVEX EDU AI.',
    keywords: [
      'AI 3D learning lab',
      'Interactive 3D learning experiments',
      'Interactive AI education',
      'SCARVEX 3D lab',
    ],
    priority: '0.9',
    changefreq: 'weekly',
    h1: 'Interactive AI 3D Learning Lab',
    subtitle:
      'Rotate, zoom, pan, and inspect science and engineering models inside your browser—with automatic 2D blueprint fallback on limited hardware.',
    breadcrumbLabel: '3D Learning Lab',
    ctaLabel: 'Enter 3D Learning Lab',
    sections: [
      {
        heading: 'Visual Science & Engineering Exploration',
        body: [
          'Go beyond static textbook figures with interactive models spanning physics, chemistry, biology, electronics, and robotics. Inspect individual components and connect visual structure directly to formulas and practical notes.',
        ],
      },
      {
        heading: 'Built to Stay Reliable Across Devices',
        body: [
          'SCARVEX carefully manages browser WebGL contexts to reduce crashes on mobile devices and laptops. Whenever WebGL is unavailable, an interactive monochrome 2D blueprint mode keeps learning uninterrupted.',
        ],
      },
    ],
    relatedPaths: ['/features', '/teacher-solutions', '/blog/interactive-3d-learning-experiments-science'],
  },
  'student-tools': {
    id: 'student-tools',
    path: '/student-tools',
    label: 'Student Tools',
    title: 'AI Tools for Students & Study Planner | SCARVEX EDU AI',
    description:
      'Discover SCARVEX EDU AI student tools: flashcards, quizzes, smart notes, Pomodoro focus timer, Study Mode locker, and offline sync.',
    keywords: [
      'AI tools for students',
      'free AI tools for students online',
      'AI study planner',
      'online student learning platform',
    ],
    priority: '0.8',
    changefreq: 'monthly',
    h1: 'AI Tools Built for Focused Student Progress',
    subtitle:
      'Plan sessions, eliminate distractions, reinforce weak topics with active recall, and track real study streaks across web and mobile.',
    breadcrumbLabel: 'Student Tools',
    ctaLabel: 'Open Student Portal',
    sections: [
      {
        heading: 'Active Recall & Exam Readiness',
        body: [
          'Organize study materials into structured notes, spaced-repetition flashcards, and randomized quizzes designed to test memory rather than passive recognition.',
        ],
      },
      {
        heading: 'Focus & Time Management',
        body: [
          'Use the built-in Pomodoro timer, Focus Mode workspace, Study Mode locker, and nap/alarm scheduler to sustain consistent study routines without switching tabs.',
        ],
      },
      {
        heading: 'Works Online & Offline',
        body: [
          'Install SCARVEX EDU AI as a Progressive Web App on Android, desktop, and Windows browsers so key study tools stay quickly accessible.',
        ],
      },
    ],
    relatedPaths: ['/ai-study-assistant', '/features', '/faq'],
  },
  'teacher-solutions': {
    id: 'teacher-solutions',
    path: '/teacher-solutions',
    label: 'Teacher Solutions',
    title: 'AI Tools for Teachers & Live Classrooms | SCARVEX EDU AI',
    description:
      'Empower educators with SCARVEX EDU AI: dedicated teacher portal, live classrooms, lesson notebooks, quiz creation, and structured paper reviews.',
    keywords: [
      'AI tools for teachers',
      'AI educational tools for teachers',
      'SCARVEX Education AI',
      'digital learning platform',
    ],
    priority: '0.8',
    changefreq: 'monthly',
    h1: 'AI Tools Designed for Teachers & Educators',
    subtitle:
      'A dedicated educator portal for running live sessions, preparing lesson materials, and giving faster, rubric-aligned feedback.',
    breadcrumbLabel: 'Teacher Solutions',
    ctaLabel: 'Open Teacher Portal',
    sections: [
      {
        heading: 'Dedicated Educator Portal',
        body: [
          'Teachers access a separate workspace tailored for lesson preparation, quiz generation, collaborative whiteboards, and classroom coordination.',
        ],
      },
      {
        heading: 'Live Classrooms & Collaboration',
        body: [
          'Host real-time sessions in SCARVEX Connect with WebRTC signaling, shared study resources, and moderated classroom messaging.',
        ],
      },
      {
        heading: 'Human-Centered Paper Review',
        body: [
          'Use Paper Correction tools to organize topic-match feedback and study recommendations while keeping final grading authority firmly in the teacher’s hands.',
        ],
      },
    ],
    relatedPaths: ['/institution-solutions', '/features', '/blog/ai-tools-for-teachers-and-classrooms'],
  },
  'institution-solutions': {
    id: 'institution-solutions',
    path: '/institution-solutions',
    label: 'Institutions',
    title: 'AI Platform for Schools & Colleges | SCARVEX EDU AI',
    description:
      'Deploy SCARVEX EDU AI across schools and colleges with role-based student and teacher portals, privacy safeguards, and admin oversight.',
    keywords: [
      'AI education technology',
      'SCARVEX Educational Technology',
      'AI educational platform',
      'online learning platform for students',
    ],
    priority: '0.8',
    changefreq: 'monthly',
    h1: 'Built for Schools, Colleges & Educational Institutions',
    subtitle:
      'Role-separated learning portals, privacy-conscious defaults, and structured administrative oversight.',
    breadcrumbLabel: 'Institution Solutions',
    ctaLabel: 'Contact SCARVEX LABS',
    sections: [
      {
        heading: 'Role-Based Access & Security',
        body: [
          'SCARVEX EDU AI enforces server-side authentication, strict access rules, separate student and teacher portals, and admin-only operational controls.',
        ],
      },
      {
        heading: 'Child Safety & Privacy Architecture',
        body: [
          'Built with DPDP Act–aligned privacy principles including opt-in analytics (off by default), minor account protections, consent logs, and self-service data export/deletion workflows.',
        ],
      },
      {
        heading: 'Web-First Accessibility',
        body: [
          'Runs cleanly in standard modern browsers across Windows, Android, tablets, and desktops without requiring specialized lab workstations.',
        ],
      },
    ],
    relatedPaths: ['/teacher-solutions', '/privacy-policy', '/contact'],
  },
  about: {
    id: 'about',
    path: '/about',
    label: 'About',
    title: 'About SCARVEX EDU AI | Created by Vignesh at SCARVEX LABS',
    description:
      'Meet SCARVEX EDU AI, an educational AI platform built by Vignesh under SCARVEX LABS to make focused, interactive learning accessible worldwide.',
    keywords: [
      'SCARVEX EDU AI',
      'SCARVEX LABS',
      'Vignesh',
      'SCARVEX AI Education',
      'SCARVEX Learning Platform',
    ],
    priority: '0.7',
    changefreq: 'monthly',
    h1: 'About SCARVEX EDU AI',
    subtitle:
      'Created by Vignesh under SCARVEX LABS — an adaptive black-and-white AI learning platform built for focus, clarity, and real mastery.',
    breadcrumbLabel: 'About',
    ctaLabel: 'Start Learning',
    sections: [
      {
        heading: 'Our Mission',
        body: [
          'SCARVEX EDU AI was created to replace scattered, noisy study apps with one calm, high-contrast learning environment powered by practical AI tools.',
          'Every workflow emphasizes real learning outcomes—understanding concepts, testing recall, visualizing science in 3D, and protecting uninterrupted focus.',
        ],
      },
      {
        heading: 'Creator & Brand Identity',
        body: [
          'SCARVEX EDU AI is designed and developed by Vignesh under SCARVEX LABS. Follow the official brand and founder channels on Instagram for genuine product updates.',
        ],
        bullets: [
          'Official Brand: SCARVEX LABS (@scarvex.labs)',
          'Founder & Creator: Vignesh (@vigneshfx08)',
          'Official Website: https://scarvexeduai.ai.studio/',
        ],
      },
    ],
    relatedPaths: ['/features', '/contact', '/blog/what-is-scarvex-edu-ai'],
  },
  faq: {
    id: 'faq',
    path: '/faq',
    label: 'FAQ',
    title: 'FAQ | SCARVEX EDU AI — Questions & Answers',
    description:
      'Find clear answers about SCARVEX EDU AI, supported devices, student and teacher portals, the 3D learning lab, privacy safeguards, and creator Vignesh.',
    keywords: ['SCARVEX EDU AI FAQ', 'AI learning platform questions', 'SCARVEX Student AI'],
    priority: '0.7',
    changefreq: 'monthly',
    h1: 'Frequently Asked Questions',
    subtitle: 'Straightforward answers about SCARVEX EDU AI features, devices, privacy, and responsible AI use.',
    breadcrumbLabel: 'FAQ',
    sections: [],
    faqs: SEO_FAQS,
    relatedPaths: ['/features', '/privacy-policy', '/contact'],
  },
  blog: {
    id: 'blog',
    path: '/blog',
    label: 'Blog',
    title: 'Educational AI Blog & Study Guides | SCARVEX EDU AI',
    description:
      'Read practical guides on AI study assistants, interactive 3D science labs, tools for teachers, and responsible AI in education from SCARVEX EDU AI.',
    keywords: [
      'AI education blog',
      'educational technology guides',
      'AI study tips',
      'responsible AI in education',
    ],
    priority: '0.8',
    changefreq: 'weekly',
    h1: 'SCARVEX EDU AI Blog & Guides',
    subtitle:
      'Original, practical guides written for students, educators, and schools exploring responsible AI in learning.',
    breadcrumbLabel: 'Blog',
    sections: [
      {
        heading: 'Explore Latest Educational Guides',
        body: [
          'Browse honest, actionable guides covering effective AI-assisted studying, browser-based 3D learning labs, teacher workflows, and privacy-first educational technology.',
        ],
      },
    ],
    relatedPaths: ['/features', '/ai-study-assistant', '/ai-3d-learning-lab', '/faq'],
  },
  contact: {
    id: 'contact',
    path: '/contact',
    label: 'Contact',
    title: 'Contact SCARVEX EDU AI | Official Brand & Creator Channels',
    description:
      'Connect with SCARVEX EDU AI, SCARVEX LABS, and creator Vignesh via official Instagram profiles or in-app privacy and grievance support.',
    keywords: ['Contact SCARVEX EDU AI', 'SCARVEX LABS Instagram', 'Vignesh SCARVEX'],
    priority: '0.6',
    changefreq: 'monthly',
    h1: 'Contact SCARVEX EDU AI',
    subtitle: 'Reach out through official verified SCARVEX LABS and creator channels.',
    breadcrumbLabel: 'Contact',
    sections: [
      {
        heading: 'Official Social & Brand Channels',
        body: [
          'SCARVEX EDU AI publishes product updates and announcements exclusively through these official Instagram profiles:',
        ],
        bullets: [
          'SCARVEX LABS: https://www.instagram.com/scarvex.labs/',
          'Vignesh (Creator): https://www.instagram.com/vigneshfx08/',
        ],
      },
      {
        heading: 'Account, Privacy & Grievance Support',
        body: [
          'Signed-in learners and guardians can submit data export, deletion, consent withdrawal, or grievance requests directly inside the app’s Legal & Privacy Center.',
        ],
      },
    ],
    relatedPaths: ['/about', '/privacy-policy', '/terms', '/faq'],
  },
  'privacy-policy': {
    id: 'privacy-policy',
    path: '/privacy-policy',
    label: 'Privacy Policy',
    title: 'Privacy Policy | SCARVEX EDU AI',
    description:
      'Read the SCARVEX EDU AI privacy policy covering data collected, storage, third-party processors, retention, deletion requests, and Grievance Officer contact details under Indian law.',
    keywords: ['SCARVEX EDU AI privacy policy', 'student data privacy', 'DPDP Act 2023'],
    priority: '0.4',
    changefreq: 'yearly',
    h1: 'Privacy Policy',
    subtitle:
      'How SCARVEX LABS (SCARVEX EDU AI) collects, stores, protects, and deletes personal data in alignment with India’s IT Act, 2000 and DPDP Act, 2023.',
    breadcrumbLabel: 'Privacy Policy',
    sections: [
      {
        heading: '1. Data We Collect & Why (Data Minimization)',
        body: [
          'SCARVEX EDU AI collects only the minimum personal data strictly needed to deliver the study features you choose to use:',
        ],
        bullets: [
          'Account details: display name, email address, authentication UID, and optional phone verification status (if configured).',
          'Age verification: date of birth is evaluated on the server to identify under-18 learners; only birth year, birth month, and eligibility status are stored.',
          'Study records: notes, flashcards, quiz scores, study planner tasks, 3D lab reports, progress XP, badges, and certificates.',
          'User-submitted content: PDFs, audio, images, or prompts you upload for tutoring or study tools.',
          'Technical & consent records: browser viewport class, cookie preferences, immutable consent timestamps, and redacted security logs.',
        ],
      },
      {
        heading: '2. How Data Is Stored & Protected',
        body: [
          'Cloud data is transmitted over HTTPS/TLS and stored in Google Cloud Firestore under default-deny, owner-isolated security rules. Offline study caches stay locally on your device. Private AI and server API keys remain strictly server-side and are never shipped to the browser.',
        ],
      },
      {
        heading: '3. Third-Party Processors',
        body: [
          'We do not sell student personal data or run third-party advertising networks or session-replay trackers. Core service providers include:',
        ],
        bullets: [
          'Google Gemini API (server-side AI tutoring and study generation from prompts you submit).',
          'Firebase Authentication (account sign-in, session tokens, email verification, and password resets).',
          'Google Cloud Firestore (isolated cloud database storage).',
          'Google Cloud Run (application hosting, HTTPS delivery, and server security controls).',
          'Optional Google Analytics 4 (loads only after explicit adult opt-in when configured; permanently disabled for under-18 accounts).',
          'Optional SMS OTP Gateway (inactive until configured by the operator).',
        ],
      },
      {
        heading: '4. Cookies, Optional Analytics & Minor Protections',
        body: [
          'Essential storage runs login security and offline flashcards. Non-essential preference and analytics storage remain OFF until you give explicit opt-in consent via the cookie banner. Accounts under 18 require verifiable parent/guardian consent, default leaderboards to private, and never load behavioral analytics.',
        ],
      },
      {
        heading: '5. Retention & How to Request Deletion',
        body: [
          'Active account and study records are kept while your account remains active. Encrypted backups rotate automatically (typically 30–60 days). Consent logs, grievance tickets, and security incident records are retained only as required for legal accountability.',
          'You can export a JSON copy of your records, withdraw consent, deactivate your account, or submit a permanent deletion request inside the app (Legal & Privacy Center → Privacy & Cookies) or by emailing [PRIVACY_CONTACT_EMAIL]. Active records are scheduled for erasure within 15 to 30 days of identity verification.',
        ],
      },
      {
        heading: '6. Statutory Notice (India DPDP Act, 2023)',
        body: [
          'Under notified rules, substantive processing obligations of India’s Digital Personal Data Protection Act, 2023 (including certain parental-consent and Data Principal rights provisions) are scheduled to commence on 13 May 2027. SCARVEX EDU AI adopts privacy-by-design controls ahead of that date.',
        ],
      },
    ],
    relatedPaths: ['/terms', '/refund-policy', '/contact', '/faq'],
  },
  terms: {
    id: 'terms',
    path: '/terms',
    label: 'Terms of Service',
    title: 'Terms & Conditions | SCARVEX EDU AI',
    description:
      'Review the SCARVEX EDU AI Terms & Conditions covering acceptable use, accounts, AI-generated educational disclaimers, certificates/badges, intellectual property, and governing law (India).',
    keywords: ['SCARVEX EDU AI terms', 'SCARVEX terms and conditions'],
    priority: '0.4',
    changefreq: 'yearly',
    h1: 'Terms & Conditions',
    subtitle:
      'Rules, disclaimers, and rights governing your use of SCARVEX EDU AI (SCARVEX LABS) under Indian law.',
    breadcrumbLabel: 'Terms & Conditions',
    sections: [
      {
        heading: '1. Acceptance & Acceptable Use',
        body: [
          'By creating an account or using SCARVEX EDU AI, operated by [LEGAL_ENTITY_NAME] under SCARVEX LABS, you agree to use the platform lawfully for educational and academic purposes. You must not harass others, upload unlawful or pirated content, attempt unauthorized access, manipulate XP/leaderboards, or bypass security or parental-consent controls.',
        ],
      },
      {
        heading: '2. Accounts, Eligibility & Minor Safety',
        body: [
          'Provide accurate registration details and keep your credentials confidential. Under India’s DPDP Act, 2023, learners under 18 require verifiable parent or legal guardian consent before unrestricted processing is enabled.',
        ],
      },
      {
        heading: '3. AI-Generated Educational Content Disclaimer',
        body: [
          'SCARVEX EDU AI uses artificial intelligence to assist learning. AI-generated explanations, summaries, quizzes, code hints, and paper reviews may occasionally be inaccurate or incomplete. Always verify important information with official textbooks, syllabi, and teachers. AI tools support learning and do not replace educators or guarantee exam scores.',
        ],
      },
      {
        heading: '4. Certificates, Badges & XP',
        body: [
          'Digital badges, XP streaks, and Master Achievement Certificates recognize learning activity completed inside SCARVEX EDU AI. They are platform-issued achievement credentials and are NOT government-accredited degrees, university transcripts, or formal academic diplomas. Forging or manipulating progress metrics may result in revocation or account suspension.',
        ],
      },
      {
        heading: '5. Intellectual Property',
        body: [
          'Platform software, UI design, workflows, badge artwork, certificate templates, logos, and the SCARVEX / SCARVEX LABS / SCARVEX EDU AI names belong to [LEGAL_ENTITY_NAME] / SCARVEX LABS or its licensors under the Indian Copyright Act, 1957 and Trade Marks Act, 1999. You retain ownership of the original notes and study materials you author or lawfully upload.',
        ],
      },
      {
        heading: '6. Governing Law & Disputes (India)',
        body: [
          'These Terms are governed by the laws of the Republic of India, including the Information Technology Act, 2000 and Consumer Protection Act, 2019. Subject to mandatory consumer forums, disputes fall under the jurisdiction of courts at [JURISDICTION_CITY_STATE_INDIA]. Before formal proceedings, please contact our Grievance Officer listed on /privacy-policy#grievance.',
        ],
      },
    ],
    relatedPaths: ['/privacy-policy', '/refund-policy', '/contact', '/about'],
  },
  'refund-policy': {
    id: 'refund-policy',
    path: '/refund-policy',
    label: 'Refund & Cancellation',
    title: 'Refund & Cancellation Policy | SCARVEX EDU AI',
    description:
      'SCARVEX EDU AI is currently free to use. Review our clear refund and cancellation policy covering any future paid plans, subscriptions, or digital purchases.',
    keywords: ['SCARVEX EDU AI refund policy', 'cancellation policy', 'Consumer Protection Act 2019'],
    priority: '0.4',
    changefreq: 'yearly',
    h1: 'Refund & Cancellation Policy',
    subtitle:
      'SCARVEX EDU AI is currently free for all learners. This policy explains our current status and how refunds and cancellations will work if paid plans are introduced later.',
    breadcrumbLabel: 'Refund & Cancellation',
    sections: [
      {
        heading: '1. Current Status: Free Platform',
        body: [
          'SCARVEX EDU AI (operated by SCARVEX LABS / [LEGAL_ENTITY_NAME]) is currently offered free of charge. No credit card, UPI, wallet, or subscription payment is collected from students, parents, or educators for access to the current web app.',
          'Because no payments are currently charged, there are no active paid subscriptions, auto-renewals, or pending refund obligations today.',
        ],
      },
      {
        heading: '2. If Paid Plans or Purchases Are Introduced Later',
        body: [
          'Should SCARVEX LABS introduce optional paid subscriptions, institutional licenses, or one-time digital add-ons in the future, clear pricing (inclusive of applicable GST), renewal terms, and a pre-payment summary will be displayed prior to checkout in compliance with the Consumer Protection Act, 2019 and Consumer Protection (E-Commerce) Rules, 2020.',
        ],
        bullets: [
          'No hidden charges or automatic upgrades from free accounts without explicit affirmative payment authorization.',
          'Cancellation: Users may cancel recurring subscriptions anytime from account billing settings prior to the next billing cycle to prevent future renewal charges; access continues through the end of the paid period.',
          'Duplicate or failed-debit charges: Verified accidental double charges or debits without plan activation will be refunded in full to the original payment method within 7 to 10 business days.',
          'Refund window for new purchases: Any future paid plan will publish an explicit refund eligibility window (at least 7 days from initial purchase unless clearly disclosed otherwise before checkout for instant consumables or custom institutional agreements).',
        ],
      },
      {
        heading: '3. How to Request Billing Support or File a Grievance',
        body: [
          'If you ever believe an unauthorized or erroneous charge has been made in the name of SCARVEX EDU AI or SCARVEX LABS, do not share card PINs or OTPs. Report it immediately to [SUPPORT_EMAIL] or our Grievance Officer at /privacy-policy#grievance with your transaction reference and date.',
        ],
      },
    ],
    relatedPaths: ['/privacy-policy', '/terms', '/contact', '/about'],
  },
};

export const PUBLIC_SEO_PAGE_LIST: SeoPageConfig[] = Object.values(SEO_PAGES);

export interface ResolvedSeoRoute {
  kind: 'page' | 'blog_article' | 'private' | 'none';
  page?: SeoPageConfig;
  article?: SeoBlogArticle;
  pathname: string;
}

export function normalizePathname(raw: string): string {
  const clean = (raw || '/').split('?')[0].split('#')[0].trim();
  if (!clean || clean === '/') return '/';
  return clean.endsWith('/') && clean.length > 1 ? clean.slice(0, -1) : clean;
}

const PRIVATE_PREFIXES = [
  '/verify',
  '/admin',
  '/dashboard',
  '/settings',
  '/account',
  '/profile',
  '/api',
  '/ws',
];

export function resolveSeoRoute(rawPathname: string): ResolvedSeoRoute {
  const pathname = normalizePathname(rawPathname);

  for (const prefix of PRIVATE_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return { kind: 'private', pathname };
    }
  }

  const matchedPage = PUBLIC_SEO_PAGE_LIST.find((p) => p.path === pathname);
  if (matchedPage) {
    return { kind: 'page', page: matchedPage, pathname };
  }

  if (pathname.startsWith('/blog/')) {
    const slug = pathname.slice('/blog/'.length);
    const matchedArticle = SEO_BLOG_ARTICLES.find((a) => a.slug === slug);
    if (matchedArticle) {
      return { kind: 'blog_article', article: matchedArticle, pathname };
    }
  }

  return { kind: 'none', pathname };
}

export function buildCanonicalUrl(pathname: string, baseOrigin: string = SEO_SITE.canonicalOrigin): string {
  const norm = normalizePathname(pathname);
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  return norm === '/' ? `${cleanOrigin}/` : `${cleanOrigin}${norm}`;
}

export function buildSeoMetadataForRoute(
  route: ResolvedSeoRoute,
  imageOrigin: string = SEO_SITE.canonicalOrigin,
): {
  title: string;
  description: string;
  keywords: string;
  canonicalUrl: string;
  ogType: 'website' | 'article';
  ogImage: string;
  robots: string;
  jsonLdGraph: Record<string, unknown>;
} {
  const cleanImageOrigin = imageOrigin.replace(/\/+$/, '');
  const ogImage = `${cleanImageOrigin}${SEO_SITE.defaultImagePath}`;
  const logoUrl = `${SEO_SITE.canonicalOrigin}${SEO_SITE.logoPath}`;

  const baseEntities: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': SEO_SITE.ids.organization,
      name: SEO_SITE.brandName,
      alternateName: SEO_SITE.parentBrand,
      url: `${SEO_SITE.canonicalOrigin}/`,
      description: SEO_SITE.organizationDescription,
      logo: {
        '@type': 'ImageObject',
        '@id': SEO_SITE.ids.logo,
        url: logoUrl,
        contentUrl: logoUrl,
        width: 512,
        height: 512,
        caption: 'SCARVEX EDU AI Logo',
      },
      image: { '@id': SEO_SITE.ids.logo },
      founder: { '@id': SEO_SITE.ids.creator },
      sameAs: [...SEO_SITE.socialUrls],
    },
    {
      '@type': 'Person',
      '@id': SEO_SITE.ids.creator,
      name: SEO_SITE.creatorName,
      sameAs: ['https://www.instagram.com/vigneshfx08/'],
      worksFor: { '@id': SEO_SITE.ids.organization },
    },
    {
      '@type': 'WebSite',
      '@id': SEO_SITE.ids.website,
      name: SEO_SITE.brandName,
      alternateName: ['SCARVEX Education AI', 'SCARVEX AI Education', 'SCARVEX Learning Platform'],
      url: `${SEO_SITE.canonicalOrigin}/`,
      description: SEO_PAGES.home.description,
      publisher: { '@id': SEO_SITE.ids.organization },
      inLanguage: 'en',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': SEO_SITE.ids.software,
      name: SEO_SITE.brandName,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web, Android, Windows',
      url: `${SEO_SITE.canonicalOrigin}/`,
      description: SEO_PAGES.home.description,
      image: `${SEO_SITE.canonicalOrigin}${SEO_SITE.defaultImagePath}`,
      creator: { '@id': SEO_SITE.ids.creator },
      publisher: { '@id': SEO_SITE.ids.organization },
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
  ];

  if (route.kind === 'private') {
    return {
      title: `${SEO_SITE.brandName} — Secure Workspace`,
      description: 'Private workspace and verification route on SCARVEX EDU AI.',
      keywords: SEO_SITE.brandName,
      canonicalUrl: buildCanonicalUrl(route.pathname),
      ogType: 'website',
      ogImage,
      robots: 'noindex, nofollow',
      jsonLdGraph: {
        '@context': 'https://schema.org',
        '@graph': baseEntities,
      },
    };
  }

  if (route.kind === 'blog_article' && route.article) {
    const a = route.article;
    const canonicalUrl = buildCanonicalUrl(a.path);
    return {
      title: a.metaTitle,
      description: a.description,
      keywords: a.keywords.join(', '),
      canonicalUrl,
      ogType: 'article',
      ogImage,
      robots: 'index, follow',
      jsonLdGraph: {
        '@context': 'https://schema.org',
        '@graph': [
          ...baseEntities,
          {
            '@type': 'WebPage',
            '@id': `${canonicalUrl}#webpage`,
            url: canonicalUrl,
            name: a.metaTitle,
            description: a.description,
            isPartOf: { '@id': SEO_SITE.ids.website },
            inLanguage: 'en',
          },
          {
            '@type': 'BlogPosting',
            '@id': `${canonicalUrl}#article`,
            headline: a.title,
            description: a.description,
            datePublished: a.publishedDate,
            dateModified: a.updatedDate,
            articleSection: a.category,
            keywords: a.keywords.join(', '),
            image: `${SEO_SITE.canonicalOrigin}${SEO_SITE.defaultImagePath}`,
            author: { '@id': SEO_SITE.ids.creator },
            publisher: { '@id': SEO_SITE.ids.organization },
            mainEntityOfPage: { '@id': `${canonicalUrl}#webpage` },
          },
          {
            '@type': 'BreadcrumbList',
            '@id': `${canonicalUrl}#breadcrumb`,
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Home',
                item: `${SEO_SITE.canonicalOrigin}/`,
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Blog',
                item: `${SEO_SITE.canonicalOrigin}/blog`,
              },
              {
                '@type': 'ListItem',
                position: 3,
                name: a.title,
                item: canonicalUrl,
              },
            ],
          },
        ],
      },
    };
  }

  const page = route.page ?? SEO_PAGES.home;
  const canonicalUrl = buildCanonicalUrl(page.path);
  const graph: Record<string, unknown>[] = [
    ...baseEntities,
    {
      '@type': 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: page.title,
      description: page.description,
      isPartOf: { '@id': SEO_SITE.ids.website },
      about: { '@id': page.id === 'home' ? SEO_SITE.ids.organization : SEO_SITE.ids.software },
      primaryImageOfPage: { '@id': SEO_SITE.ids.logo },
      inLanguage: 'en',
    },
  ];

  if (page.path !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${SEO_SITE.canonicalOrigin}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: page.breadcrumbLabel,
          item: canonicalUrl,
        },
      ],
    });
  }

  if (page.id === 'faq' && page.faqs && page.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: page.faqs.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  return {
    title: page.title,
    description: page.description,
    keywords: page.keywords.join(', '),
    canonicalUrl,
    ogType: 'website',
    ogImage,
    robots: page.noindex ? 'noindex, nofollow' : 'index, follow',
    jsonLdGraph: {
      '@context': 'https://schema.org',
      '@graph': graph,
    },
  };
}

export function isPublicSeoPath(rawPathname: string): boolean {
  const route = resolveSeoRoute(rawPathname);
  return route.kind === 'page' || route.kind === 'blog_article';
}

export function getAllIndexableUrls(): Array<{
  loc: string;
  lastmod: string;
  changefreq: string;
  priority: string;
}> {
  const pages = PUBLIC_SEO_PAGE_LIST.filter((p) => !p.noindex).map((p) => ({
    loc: buildCanonicalUrl(p.path),
    lastmod: SEO_SITE.lastUpdated,
    changefreq: p.changefreq,
    priority: p.priority,
  }));

  const articles = SEO_BLOG_ARTICLES.map((a) => ({
    loc: buildCanonicalUrl(a.path),
    lastmod: a.updatedDate,
    changefreq: 'monthly',
    priority: '0.7',
  }));

  return [...pages, ...articles];
}
