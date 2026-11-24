// Pure helpers for the quiz editor: the editable "draft" shape (time in minutes, strings
// everywhere) and conversion to/from what the API stores (time in seconds). Validation
// mirrors the server's rules so people see problems before saving; the server re-checks everything.

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;

export const blankQuestion = () => ({ question: '', options: ['', ''], correctAnswer: 0, explanation: '', marks: 1 });

export const blankQuiz = () => ({
  title: '',
  passingScore: 70,
  timeLimitMinutes: 10,
  questions: [blankQuestion()],
  attemptCount: 0,
});

export const quizToDraft = (quiz) => ({
  _id: quiz._id,
  title: quiz.title,
  passingScore: quiz.passingScore,
  timeLimitMinutes: Math.max(1, Math.round((quiz.timeLimit || 600) / 60)),
  questions: (quiz.questions || []).map((q) => ({
    question: q.question,
    options: [...q.options],
    correctAnswer: q.correctAnswer,
    explanation: q.explanation || '',
    marks: q.marks || 1,
  })),
  attemptCount: quiz.attemptCount || 0,
});

export const draftToPayload = (draft) => ({
  title: draft.title.trim(),
  passingScore: Number(draft.passingScore),
  timeLimit: Math.round(Number(draft.timeLimitMinutes) * 60),
  questions: draft.questions.map((q) => ({
    question: q.question.trim(),
    options: q.options.map((o) => o.trim()),
    correctAnswer: q.correctAnswer,
    explanation: q.explanation.trim(),
    marks: Number(q.marks),
  })),
});

const isBlank = (v) => v === '' || v === null || v === undefined;

// Returns the first problem found as a message that says what to fix, or null if the draft is fine.
export const validateDraft = (draft) => {
  if (!draft.title.trim()) return 'Quiz title is required.';
  if (draft.title.trim().length > 150) return 'Quiz title must be 150 characters or fewer.';

  const pass = Number(draft.passingScore);
  if (isBlank(draft.passingScore) || !Number.isFinite(pass) || pass < 0 || pass > 100) {
    return 'Passing score must be a number from 0 to 100.';
  }

  const minutes = Number(draft.timeLimitMinutes);
  if (isBlank(draft.timeLimitMinutes) || !Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
    return 'Time limit must be a whole number of minutes between 1 and 240.';
  }

  if (draft.questions.length < 1) return 'Add at least one question.';

  for (let i = 0; i < draft.questions.length; i += 1) {
    const q = draft.questions[i];
    const label = `Question ${i + 1}`;
    if (!q.question.trim()) return `${label}: enter the question text.`;
    if (q.options.length < MIN_OPTIONS || q.options.length > MAX_OPTIONS) {
      return `${label}: provide between ${MIN_OPTIONS} and ${MAX_OPTIONS} answer options.`;
    }
    if (q.options.some((o) => !o.trim())) return `${label}: every answer option needs text (or remove the empty one).`;
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length) {
      return `${label}: two answer options are identical.`;
    }
    if (!Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer >= q.options.length) {
      return `${label}: choose which option is correct.`;
    }
    const marks = Number(q.marks);
    if (isBlank(q.marks) || !Number.isInteger(marks) || marks < 1 || marks > 100) {
      return `${label}: marks must be a whole number from 1 to 100.`;
    }
  }
  return null;
};
