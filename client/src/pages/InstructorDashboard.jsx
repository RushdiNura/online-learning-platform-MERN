import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import {
  FiPlus, FiHelpCircle, FiEdit2, FiTrash2, FiUsers, FiDollarSign, FiBookOpen, FiEye, FiStar, FiUploadCloud, FiArchive,
} from 'react-icons/fi';
import { getInstructorCourses, deleteCourse, updateCourse } from '../services/courseService';
import Button from '../components/ui/Button';
import Spinner from '../components/ui/Spinner';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import StatusBadge from '../components/ui/StatusBadge';

// Tailwind's JIT compiler needs full class names present in source (not built via
// template strings) to include them in the CSS bundle, so tones are mapped explicitly.
const TONE_CLASSES = {
  primary: 'bg-primary-100 text-primary-700',
  emerald: 'bg-emerald-100 text-emerald-700',
  amber: 'bg-amber-100 text-amber-700',
};

const StatCard = ({ icon, value, label, tone = 'primary' }) => (
  <div className="flex items-center gap-4 rounded-xl border border-gray-200 p-5">
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${TONE_CLASSES[tone]}`}>{icon}</span>
    <div>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-sm text-gray-500">{label}</p>
    </div>
  </div>
);

const InstructorDashboard = () => {
  const { user } = useSelector((state) => state.auth);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null); // course object
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  const loadCourses = async () => {
    if (!user?._id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getInstructorCourses(user._id);
      setCourses(data);
    } catch (err) {
      setLoadError(err.response?.data?.message || "We couldn't load your courses.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCourses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteCourse(pendingDelete._id);
      setCourses((prev) => prev.filter((c) => c._id !== pendingDelete._id));
      toast.success('Course deleted successfully');
      setPendingDelete(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete course. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const togglePublish = async (course) => {
    const nextStatus = course.status === 'published' ? 'draft' : 'published';
    setTogglingId(course._id);
    try {
      const updated = await updateCourse(course._id, { status: nextStatus });
      setCourses((prev) => prev.map((c) => (c._id === course._id ? updated : c)));
      toast.success(nextStatus === 'published' ? 'Course published successfully' : 'Course moved back to draft');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update course status.');
    } finally {
      setTogglingId(null);
    }
  };

  const publishedCount = courses.filter((c) => c.status === 'published').length;
  const draftCount = courses.filter((c) => c.status === 'draft').length;
  const totalStudents = courses.reduce((s, c) => s + c.studentsCount, 0);
  const totalRevenue = courses.reduce((s, c) => s + c.studentsCount * c.price, 0);
  const ratedCourses = courses.filter((c) => c.rating?.count > 0);
  const avgRating = ratedCourses.length
    ? (ratedCourses.reduce((s, c) => s + c.rating.average, 0) / ratedCourses.length).toFixed(1)
    : '—';

  if (loading) return <Spinner className="py-32" />;

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-32 text-center">
        <p className="text-lg font-medium text-gray-800">Something went wrong</p>
        <p className="mt-1 text-sm text-gray-500">{loadError}</p>
        <Button className="mt-5" onClick={loadCourses}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-gray-900">Instructor dashboard</h1>
          <p className="mt-1 text-sm text-gray-500">Manage your courses and track performance.</p>
        </div>
        <Link to="/instructor/courses/new">
          <Button><FiPlus /> New course</Button>
        </Link>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard icon={<FiBookOpen />} value={courses.length} label="Total courses" tone="primary" />
        <StatCard icon={<FiUploadCloud />} value={publishedCount} label="Published" tone="emerald" />
        <StatCard icon={<FiArchive />} value={draftCount} label="Drafts" tone="amber" />
        <StatCard icon={<FiUsers />} value={totalStudents} label="Total students" tone="primary" />
        <StatCard icon={<FiStar />} value={avgRating} label="Avg. rating" tone="amber" />
      </div>

      <div className="mt-4 flex items-center gap-2 rounded-xl border border-gray-200 p-4 text-sm text-gray-600">
        <FiDollarSign className="text-emerald-600" />
        Estimated lifetime revenue: <span className="font-semibold text-gray-900">${totalRevenue.toFixed(2)}</span>
      </div>

      <section className="mt-10">
        <h2 className="font-display text-xl font-semibold text-gray-900">Your courses</h2>

        {courses.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-gray-300 py-16 text-center">
            <p className="text-base font-medium text-gray-700">No courses yet</p>
            <p className="mt-1 text-sm text-gray-500">Create your first course to start teaching on Lumenlearn.</p>
            <Link to="/instructor/courses/new">
              <Button className="mt-4"><FiPlus /> Create your first course</Button>
            </Link>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Students</th>
                  <th className="px-4 py-3">Rating</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {courses.map((c) => (
                  <tr key={c._id}>
                    <td className="max-w-xs truncate px-4 py-3 font-medium text-gray-900">
                      <Link to={`/courses/${c._id}`} className="hover:text-primary-700">{c.title}</Link>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                    <td className="px-4 py-3">{c.studentsCount}</td>
                    <td className="px-4 py-3">{c.rating?.count > 0 ? c.rating.average.toFixed(1) : '—'}</td>
                    <td className="px-4 py-3">{c.price > 0 ? `$${c.price}` : 'Free'}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-3">
                        <Link to={`/courses/${c._id}`} title="View course page" className="text-gray-400 hover:text-primary-600">
                          <FiEye />
                        </Link>
                        <Link to={`/instructor/courses/${c._id}/quizzes`} title="Manage quizzes" aria-label={`Manage quizzes for ${c.title}`} className="text-gray-400 hover:text-primary-600">
                          <FiHelpCircle />
                        </Link>
                        <Link to={`/instructor/courses/${c._id}/edit`} title="Edit course" className="text-gray-400 hover:text-primary-600">
                          <FiEdit2 />
                        </Link>
                        <button
                          onClick={() => togglePublish(c)}
                          disabled={togglingId === c._id}
                          title={c.status === 'published' ? 'Unpublish (move back to draft)' : 'Publish this course'}
                          className="text-gray-400 hover:text-emerald-600 disabled:opacity-50"
                        >
                          <FiUploadCloud />
                        </button>
                        <button
                          onClick={() => setPendingDelete(c)}
                          title="Delete course"
                          className="text-gray-400 hover:text-red-600"
                        >
                          <FiTrash2 />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete course?"
        description={pendingDelete ? `Are you sure you want to delete "${pendingDelete.title}"? This permanently removes the course along with its enrollments, progress, reviews and quizzes. Certificates already issued are kept. This action cannot be undone.` : ''}
        confirmLabel="Delete course"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setPendingDelete(null)}
      />
    </div>
  );
};

export default InstructorDashboard;
