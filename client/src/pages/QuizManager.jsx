import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiTrash2 } from 'react-icons/fi';
import { getCourse } from '../services/courseService';
import { getManageQuizzes, createQuiz, updateQuiz, deleteQuiz } from '../services/quizService';
import { blankQuiz, quizToDraft } from '../utils/quizDraft';
import QuizEditor from '../components/quiz/QuizEditor';
import Breadcrumbs from '../components/ui/Breadcrumbs';
import Button from '../components/ui/Button';
import Spinner from '../components/ui/Spinner';
import ConfirmDialog from '../components/ui/ConfirmDialog';

const formatMinutes = (seconds) => `${Math.max(1, Math.round((seconds || 0) / 60))} min`;

// Instructor page: /instructor/courses/:id/quizzes — list, create, edit and delete a course's quizzes.
const QuizManager = () => {
  const { id: courseId } = useParams();
  const [course, setCourse] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [editing, setEditing] = useState(null); // null, or the draft being created/edited
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [courseData, quizData] = await Promise.all([getCourse(courseId), getManageQuizzes(courseId)]);
      setCourse(courseData);
      setQuizzes(quizData);
    } catch (err) {
      setLoadError(err.response?.data?.message || "We couldn't load this course's quizzes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const handleSave = async (payload) => {
    setSaving(true);
    try {
      if (editing._id) {
        const updated = await updateQuiz(editing._id, payload);
        setQuizzes((prev) => prev.map((q) => (q._id === updated._id ? { ...q, ...updated } : q)));
        toast.success('Quiz updated successfully');
      } else {
        const created = await createQuiz({ ...payload, courseId });
        setQuizzes((prev) => [...prev, { ...created, attemptCount: 0 }]);
        toast.success('Quiz created successfully');
      }
      setEditing(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save the quiz. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteQuiz(pendingDelete._id);
      setQuizzes((prev) => prev.filter((q) => q._id !== pendingDelete._id));
      toast.success('Quiz deleted');
      setPendingDelete(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete the quiz. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <Spinner className="py-32" />;

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-32 text-center">
        <p className="text-lg font-medium text-gray-800">Something went wrong</p>
        <p className="mt-1 text-sm text-gray-500">{loadError}</p>
        <Button className="mt-5" onClick={load}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: 'Instructor dashboard', to: '/instructor/dashboard' },
          { label: course?.title || 'Course', to: `/instructor/courses/${courseId}/edit` },
          { label: 'Quizzes' },
        ]}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-gray-900">
            {editing ? (editing._id ? 'Edit quiz' : 'New quiz') : 'Quizzes'}
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Students enrolled in this course can take these quizzes from the lesson page.
          </p>
        </div>
        {!editing && (
          <Button onClick={() => setEditing(blankQuiz())}>
            <FiPlus /> New quiz
          </Button>
        )}
      </div>

      <div className="mt-6">
        {editing ? (
          <QuizEditor
            key={editing._id || 'new'}
            initial={editing}
            saving={saving}
            onSave={handleSave}
            onCancel={() => !saving && setEditing(null)}
          />
        ) : quizzes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 py-16 text-center">
            <p className="text-base font-medium text-gray-700">No quizzes yet</p>
            <p className="mt-1 text-sm text-gray-500">Create a quiz so students can test what they've learned.</p>
            <Button className="mt-4" onClick={() => setEditing(blankQuiz())}>
              <FiPlus /> Create your first quiz
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200">
            {quizzes.map((quiz) => (
              <li key={quiz._id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium text-gray-900">{quiz.title}</p>
                  <p className="mt-0.5 text-sm text-gray-500">
                    {quiz.questions.length} question{quiz.questions.length === 1 ? '' : 's'} · pass at {quiz.passingScore}% ·{' '}
                    {formatMinutes(quiz.timeLimit)} · {quiz.attemptCount || 0} attempt{quiz.attemptCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => setEditing(quizToDraft(quiz))}
                    className="flex items-center gap-1 text-sm text-gray-500 hover:text-primary-700"
                    aria-label={`Edit quiz ${quiz.title}`}
                  >
                    <FiEdit2 size={14} /> Edit
                  </button>
                  <button
                    onClick={() => setPendingDelete(quiz)}
                    className="flex items-center gap-1 text-sm text-gray-500 hover:text-red-600"
                    aria-label={`Delete quiz ${quiz.title}`}
                  >
                    <FiTrash2 size={14} /> Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete quiz?"
        description={
          pendingDelete
            ? `Are you sure you want to delete "${pendingDelete.title}"? Students' scores for this quiz are removed from their progress. This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete quiz"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setPendingDelete(null)}
      />
    </div>
  );
};

export default QuizManager;
