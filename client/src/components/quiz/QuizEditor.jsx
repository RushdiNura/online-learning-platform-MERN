import { useState } from 'react';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { blankQuestion, draftToPayload, validateDraft, MIN_OPTIONS, MAX_OPTIONS } from '../../utils/quizDraft';

// Form for creating or editing one quiz. Calls onSave(payload) with API-ready data once the
// draft passes validation; the parent owns the network request and the `saving` flag.
const QuizEditor = ({ initial, saving = false, onSave, onCancel }) => {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');

  const setField = (field, value) => setDraft((d) => ({ ...d, [field]: value }));
  const setQuestion = (qi, patch) =>
    setDraft((d) => ({ ...d, questions: d.questions.map((q, i) => (i === qi ? { ...q, ...patch } : q)) }));

  const setOption = (qi, oi, value) =>
    setQuestion(qi, { options: draft.questions[qi].options.map((o, i) => (i === oi ? value : o)) });

  const addOption = (qi) => setQuestion(qi, { options: [...draft.questions[qi].options, ''] });

  const removeOption = (qi, oi) => {
    const q = draft.questions[qi];
    const options = q.options.filter((_, i) => i !== oi);
    // Keep "which option is correct" pointing at the same answer after an option is removed.
    let correctAnswer = q.correctAnswer;
    if (oi < correctAnswer) correctAnswer -= 1;
    else if (oi === correctAnswer) correctAnswer = 0;
    setQuestion(qi, { options, correctAnswer });
  };

  const addQuestion = () => setDraft((d) => ({ ...d, questions: [...d.questions, blankQuestion()] }));
  const removeQuestion = (qi) => setDraft((d) => ({ ...d, questions: d.questions.filter((_, i) => i !== qi) }));

  const submit = (e) => {
    e.preventDefault();
    const problem = validateDraft(draft);
    setError(problem || '');
    if (!problem) onSave(draftToPayload(draft));
  };

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      {draft.attemptCount > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {draft.attemptCount} attempt{draft.attemptCount === 1 ? '' : 's'} already recorded for this quiz. Scores students
          have already received are kept and won't be recalculated if you change the questions.
        </p>
      )}

      <section className="space-y-4 rounded-xl border border-gray-200 p-5">
        <Input
          label="Quiz title"
          value={draft.title}
          onChange={(e) => setField('title', e.target.value)}
          placeholder="e.g. Chapter 1 review"
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Passing score (%)"
            type="number"
            min="0"
            max="100"
            value={draft.passingScore}
            onChange={(e) => setField('passingScore', e.target.value)}
          />
          <Input
            label="Time limit (minutes)"
            type="number"
            min="1"
            max="240"
            value={draft.timeLimitMinutes}
            onChange={(e) => setField('timeLimitMinutes', e.target.value)}
          />
        </div>
      </section>

      {draft.questions.map((q, qi) => (
        <section key={qi} className="space-y-4 rounded-xl border border-gray-200 p-5" aria-label={`Question ${qi + 1}`}>
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-gray-900">Question {qi + 1}</h3>
            <button
              type="button"
              onClick={() => removeQuestion(qi)}
              disabled={draft.questions.length === 1}
              className="flex items-center gap-1 text-sm text-gray-400 hover:text-red-600 disabled:opacity-30 disabled:hover:text-gray-400"
              aria-label={`Remove question ${qi + 1}`}
            >
              <FiTrash2 size={14} /> Remove
            </button>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">Question</span>
            <textarea
              value={q.question}
              onChange={(e) => setQuestion(qi, { question: e.target.value })}
              rows={2}
              className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
              placeholder="What do you want to ask?"
            />
          </label>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-gray-700">
              Answer options <span className="font-normal text-gray-400">(select the correct one)</span>
            </legend>
            <div className="space-y-2">
              {q.options.map((option, oi) => (
                <div key={oi} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`correct-${qi}`}
                    checked={q.correctAnswer === oi}
                    onChange={() => setQuestion(qi, { correctAnswer: oi })}
                    aria-label={`Mark option ${oi + 1} of question ${qi + 1} as correct`}
                    className="h-4 w-4 shrink-0 accent-primary-600"
                  />
                  <input
                    value={option}
                    onChange={(e) => setOption(qi, oi, e.target.value)}
                    placeholder={`Option ${oi + 1}`}
                    aria-label={`Question ${qi + 1} option ${oi + 1}`}
                    className="flex-1 rounded-lg border border-gray-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
                  />
                  <button
                    type="button"
                    onClick={() => removeOption(qi, oi)}
                    disabled={q.options.length <= MIN_OPTIONS}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-gray-400 hover:border-red-200 hover:text-red-600 disabled:opacity-30"
                    aria-label={`Remove option ${oi + 1} of question ${qi + 1}`}
                  >
                    <FiTrash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => addOption(qi)}
              disabled={q.options.length >= MAX_OPTIONS}
              className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline disabled:opacity-40 disabled:no-underline"
            >
              <FiPlus size={12} /> Add option
            </button>
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="sm:col-span-3">
              <Input
                label="Explanation (shown after submitting, optional)"
                value={q.explanation}
                onChange={(e) => setQuestion(qi, { explanation: e.target.value })}
                placeholder="Why is this the right answer?"
              />
            </div>
            <Input
              label="Marks"
              type="number"
              min="1"
              max="100"
              value={q.marks}
              onChange={(e) => setQuestion(qi, { marks: e.target.value })}
            />
          </div>
        </section>
      ))}

      <button
        type="button"
        onClick={addQuestion}
        className="flex items-center gap-1 text-sm font-semibold text-primary-700 hover:underline"
      >
        <FiPlus size={14} /> Add question
      </button>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save quiz
        </Button>
      </div>
    </form>
  );
};

export default QuizEditor;
