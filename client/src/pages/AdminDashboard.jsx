import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiUsers, FiBookOpen, FiDollarSign, FiStar, FiUserCheck, FiUserX, FiAward, FiTrendingUp,
} from 'react-icons/fi';
import { getPlatformStats, getAllUsers, deactivateUser, activateUser, getAllCoursesAdmin } from '../services/adminService';
import { deleteCourse } from '../services/courseService';
import Button from '../components/ui/Button';
import Spinner from '../components/ui/Spinner';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import StatusBadge from '../components/ui/StatusBadge';

const TONE_CLASSES = {
  primary: 'bg-primary-100 text-primary-700',
  emerald: 'bg-emerald-100 text-emerald-700',
  amber: 'bg-amber-100 text-amber-700',
  gray: 'bg-gray-100 text-gray-700',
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

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'courses', label: 'Courses' },
];

const AdminDashboard = () => {
  const [tab, setTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [courses, setCourses] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pendingToggleUser, setPendingToggleUser] = useState(null);
  const [pendingDeleteCourse, setPendingDeleteCourse] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getPlatformStats();
      setStats(data);
    } catch (err) {
      setError(err.response?.data?.message || "We couldn't load platform statistics.");
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async (role = roleFilter) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAllUsers(role ? { role } : {});
      setUsers(data.users);
    } catch (err) {
      setError(err.response?.data?.message || "We couldn't load users.");
    } finally {
      setLoading(false);
    }
  };

  const loadCourses = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAllCoursesAdmin();
      setCourses(data.courses);
    } catch (err) {
      setError(err.response?.data?.message || "We couldn't load courses.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'overview') loadOverview();
    else if (tab === 'users') loadUsers();
    else if (tab === 'courses') loadCourses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const retry = () => {
    if (tab === 'overview') loadOverview();
    else if (tab === 'users') loadUsers();
    else loadCourses();
  };

  const confirmToggleUser = async () => {
    if (!pendingToggleUser) return;
    setActionLoading(true);
    try {
      if (pendingToggleUser.isActive) {
        await deactivateUser(pendingToggleUser._id);
        toast.success(`${pendingToggleUser.name} has been deactivated`);
      } else {
        await activateUser(pendingToggleUser._id);
        toast.success(`${pendingToggleUser.name} has been reactivated`);
      }
      setUsers((prev) =>
        prev.map((u) => (u._id === pendingToggleUser._id ? { ...u, isActive: !pendingToggleUser.isActive } : u))
      );
      setPendingToggleUser(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update this user.');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmDeleteCourse = async () => {
    if (!pendingDeleteCourse) return;
    setActionLoading(true);
    try {
      await deleteCourse(pendingDeleteCourse._id);
      setCourses((prev) => prev.filter((c) => c._id !== pendingDeleteCourse._id));
      toast.success('Course removed from the platform');
      setPendingDeleteCourse(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete this course.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-semibold text-gray-900">Platform administration</h1>
      <p className="mt-1 text-sm text-gray-500">Oversee users, courses, and overall platform health.</p>

      <div className="mt-6 flex gap-1 border-b border-gray-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === t.id ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-8">
        {loading ? (
          <Spinner className="py-24" />
        ) : error ? (
          <div className="mx-auto max-w-xl py-24 text-center">
            <p className="text-lg font-medium text-gray-800">Something went wrong</p>
            <p className="mt-1 text-sm text-gray-500">{error}</p>
            <Button className="mt-5" onClick={retry}>Retry</Button>
          </div>
        ) : tab === 'overview' && stats ? (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard icon={<FiUsers />} value={stats.stats.totalUsers} label="Total users" tone="primary" />
              <StatCard icon={<FiBookOpen />} value={stats.stats.totalCourses} label="Total courses" tone="primary" />
              <StatCard icon={<FiTrendingUp />} value={stats.stats.totalEnrollments} label="Total enrollments" tone="emerald" />
              <StatCard icon={<FiDollarSign />} value={`$${stats.stats.totalRevenue.toFixed(2)}`} label="Est. platform revenue" tone="emerald" />
              <StatCard icon={<FiUsers />} value={stats.stats.totalStudents} label="Students" tone="gray" />
              <StatCard icon={<FiUsers />} value={stats.stats.totalInstructors} label="Instructors" tone="gray" />
              <StatCard icon={<FiAward />} value={stats.stats.publishedCourses} label="Published courses" tone="emerald" />
              <StatCard icon={<FiStar />} value={stats.stats.platformAvgRating || '—'} label="Avg. course rating" tone="amber" />
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-gray-200 p-5">
                <h3 className="font-display text-base font-semibold text-gray-900">Recent signups</h3>
                <ul className="mt-3 divide-y divide-gray-100">
                  {stats.recentUsers.map((u) => (
                    <li key={u._id} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="text-gray-700">{u.name}</span>
                      <span className="capitalize text-gray-400">{u.role}</span>
                    </li>
                  ))}
                  {stats.recentUsers.length === 0 && <p className="py-2 text-sm text-gray-400">No signups yet.</p>}
                </ul>
              </div>
              <div className="rounded-xl border border-gray-200 p-5">
                <h3 className="font-display text-base font-semibold text-gray-900">Recent enrollments</h3>
                <ul className="mt-3 divide-y divide-gray-100">
                  {stats.recentEnrollments.map((e) => (
                    <li key={e._id} className="py-2.5 text-sm text-gray-700">
                      <span className="font-medium">{e.userId?.name}</span> enrolled in{' '}
                      <span className="text-gray-500">{e.courseId?.title}</span>
                    </li>
                  ))}
                  {stats.recentEnrollments.length === 0 && <p className="py-2 text-sm text-gray-400">No enrollments yet.</p>}
                </ul>
              </div>
            </div>
          </>
        ) : tab === 'users' ? (
          <>
            <div className="mb-4 flex gap-2">
              {['', 'student', 'instructor', 'admin'].map((r) => (
                <button
                  key={r || 'all'}
                  onClick={() => {
                    setRoleFilter(r);
                    loadUsers(r);
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium capitalize ${
                    roleFilter === r ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {r || 'All'}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.map((u) => (
                    <tr key={u._id}>
                      <td className="px-4 py-3 font-medium text-gray-900">{u.name}</td>
                      <td className="px-4 py-3 text-gray-500">{u.email}</td>
                      <td className="px-4 py-3 capitalize text-gray-600">{u.role}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {u.role !== 'admin' && (
                          <button
                            onClick={() => setPendingToggleUser(u)}
                            title={u.isActive ? 'Deactivate user' : 'Reactivate user'}
                            className={u.isActive ? 'text-gray-400 hover:text-red-600' : 'text-gray-400 hover:text-emerald-600'}
                          >
                            {u.isActive ? <FiUserX /> : <FiUserCheck />}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {users.length === 0 && <p className="py-10 text-center text-sm text-gray-400">No users found for this filter.</p>}
            </div>
          </>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Instructor</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Students</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {courses.map((c) => (
                  <tr key={c._id}>
                    <td className="max-w-xs truncate px-4 py-3 font-medium text-gray-900">
                      <Link to={`/courses/${c._id}`} className="hover:text-primary-700">{c.title}</Link>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{c.instructor?.name || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                    <td className="px-4 py-3">{c.studentsCount}</td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => setPendingDeleteCourse(c)} title="Remove course" className="text-gray-400 hover:text-red-600">
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {courses.length === 0 && <p className="py-10 text-center text-sm text-gray-400">No courses on the platform yet.</p>}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingToggleUser)}
        title={pendingToggleUser?.isActive ? 'Deactivate this user?' : 'Reactivate this user?'}
        description={
          pendingToggleUser?.isActive
            ? `${pendingToggleUser?.name} will no longer be able to sign in. You can reactivate their account at any time.`
            : `${pendingToggleUser?.name} will regain access to their account.`
        }
        confirmLabel={pendingToggleUser?.isActive ? 'Deactivate' : 'Reactivate'}
        danger={pendingToggleUser?.isActive}
        loading={actionLoading}
        onConfirm={confirmToggleUser}
        onCancel={() => !actionLoading && setPendingToggleUser(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteCourse)}
        title="Remove this course?"
        description={pendingDeleteCourse ? `"${pendingDeleteCourse.title}" will be permanently removed from the platform, along with its enrollments, progress, reviews and quizzes. Certificates already issued are kept. This cannot be undone.` : ''}
        confirmLabel="Remove course"
        loading={actionLoading}
        onConfirm={confirmDeleteCourse}
        onCancel={() => !actionLoading && setPendingDeleteCourse(null)}
      />
    </div>
  );
};

export default AdminDashboard;
