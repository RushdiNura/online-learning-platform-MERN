import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiPlus, FiTrash2, FiCheck } from 'react-icons/fi';
import { getCourse, createCourse, updateCourse } from '../services/courseService';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import ImageUpload from '../components/ui/ImageUpload';
import Spinner from '../components/ui/Spinner';
import Breadcrumbs from '../components/ui/Breadcrumbs';

const CATEGORIES = ['Web Development', 'Data Science', 'Design', 'Business', 'Marketing', 'Mobile Development'];
const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'All Levels'];

const emptyCourse = {
  title: '',
  shortDescription: '',
  description: '',
  category: CATEGORIES[0],
  level: 'Beginner',
  price: 0,
  thumbnail: '',
  whatYouWillLearn: [''],
  requirements: [''],
  tags: [],
  sections: [],
  status: 'draft',
};

// Generic helper for editing an array-of-strings field (whatYouWillLearn, requirements)
const ListEditor = ({ label, items, onChange, placeholder }) => (
  <div>
    <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex gap-2">
          <input
            value={item}
            onChange={(e) => onChange(items.map((v, idx) => (idx === i ? e.target.value : v)))}
            placeholder={placeholder}
            className="flex-1 rounded-lg border border-gray-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
          />
          <button
            type="button"
            onClick={() => onChange(items.filter((_, idx) => idx !== i))}
            disabled={items.length === 1}
            className="rounded-lg border border-gray-200 px-3 text-gray-400 hover:border-red-200 hover:text-red-600 disabled:opacity-30"
          >
            <FiTrash2 size={14} />
          </button>
        </div>
      ))}
    </div>
    <button
      type="button"
      onClick={() => onChange([...items, ''])}
      className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
    >
      <FiPlus size={12} /> Add item
    </button>
  </div>
);

const CourseEditor = () => {
  const { id } = useParams();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState(emptyCourse);
  const [loading, setLoading] = useState(isEditMode);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  const loadCourse = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const course = await getCourse(id);
      setForm({
        ...emptyCourse,
        ...course,
        whatYouWillLearn: course.whatYouWillLearn?.length ? course.whatYouWillLearn : [''],
        requirements: course.requirements?.length ? course.requirements : [''],
      });
    } catch (err) {
      setLoadError(err.response?.data?.message || 'Could not load this course.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isEditMode) loadCourse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const validate = () => {
    const next = {};
    if (!form.title || form.title.trim().length < 5) next.title = 'Course title must be at least 5 characters.';
    if (!form.description || form.description.trim().length < 20) next.description = 'Description must be at least 20 characters.';
    if (form.price === '' || Number(form.price) < 0) next.price = 'Enter a valid price (0 for a free course).';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const buildPayload = (statusOverride) => ({
    ...form,
    price: Number(form.price) || 0,
    whatYouWillLearn: form.whatYouWillLearn.filter((s) => s.trim()),
    requirements: form.requirements.filter((s) => s.trim()),
    status: statusOverride || form.status,
  });

  const handleSave = async (e, statusOverride) => {
    e?.preventDefault();
    if (!validate()) {
      toast.error('Please fix the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload(statusOverride);
      if (isEditMode) {
        await updateCourse(id, payload);
        toast.success(statusOverride === 'published' ? 'Course published successfully' : 'Course updated successfully');
      } else {
        const created = await createCourse(payload);
        toast.success(statusOverride === 'published' ? 'Course published successfully' : 'Course saved as draft');
        navigate(`/instructor/courses/${created._id}/edit`, { replace: true });
        setSaving(false);
        return;
      }
      navigate('/instructor/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // --- Section / lecture builder ---
  const addSection = () => setForm((f) => ({ ...f, sections: [...f.sections, { title: 'New section', lectures: [] }] }));
  const removeSection = (idx) => setForm((f) => ({ ...f, sections: f.sections.filter((_, i) => i !== idx) }));
  const updateSectionTitle = (idx, title) =>
    setForm((f) => ({ ...f, sections: f.sections.map((s, i) => (i === idx ? { ...s, title } : s)) }));
  const addLecture = (sIdx) =>
    setForm((f) => ({
      ...f,
      sections: f.sections.map((s, i) =>
        i === sIdx ? { ...s, lectures: [...s.lectures, { title: 'New lecture', duration: 300, videoUrl: '', preview: false }] } : s
      ),
    }));
  const updateLecture = (sIdx, lIdx, patch) =>
    setForm((f) => ({
      ...f,
      sections: f.sections.map((s, i) =>
        i === sIdx ? { ...s, lectures: s.lectures.map((l, li) => (li === lIdx ? { ...l, ...patch } : l)) } : s
      ),
    }));
  const removeLecture = (sIdx, lIdx) =>
    setForm((f) => ({
      ...f,
      sections: f.sections.map((s, i) => (i === sIdx ? { ...s, lectures: s.lectures.filter((_, li) => li !== lIdx) } : s)),
    }));

  if (loading) return <Spinner className="py-32" />;

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-32 text-center">
        <p className="text-lg font-medium text-gray-800">Something went wrong</p>
        <p className="mt-1 text-sm text-gray-500">{loadError}</p>
        <Button className="mt-5" onClick={loadCourse}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: 'Instructor dashboard', to: '/instructor/dashboard' },
          { label: isEditMode ? 'Edit course' : 'New course' },
        ]}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-gray-900">
            {isEditMode ? 'Edit course' : 'Create a new course'}
          </h1>
          {isEditMode && <p className="mt-1 text-sm text-gray-500">Status: <span className="font-medium capitalize">{form.status}</span></p>}
        </div>
        {isEditMode && (
          <Link
            to={`/instructor/courses/${id}/quizzes`}
            className="inline-flex items-center gap-2 rounded-full border border-primary-200 px-4 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
          >
            Manage quizzes
          </Link>
        )}
      </div>

      <form onSubmit={handleSave} className="mt-6 space-y-8">
        <section className="space-y-4 rounded-xl border border-gray-200 p-6">
          <h2 className="font-display text-lg font-semibold text-gray-900">Basics</h2>
          <Input
            label="Course title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            error={errors.title}
            placeholder="e.g. Complete React Developer Course"
          />
          <Input
            label="Short description"
            value={form.shortDescription}
            onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
            placeholder="One sentence that sells the course (shown on course cards)"
          />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">Full description</span>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={5}
              placeholder="What does this course cover? Who is it for?"
              className={`w-full rounded-lg border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 ${
                errors.description ? 'border-red-400 focus:ring-red-200' : 'border-gray-300 focus:ring-primary-200'
              }`}
            />
            {errors.description && <span className="mt-1 block text-xs text-red-600">{errors.description}</span>}
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-gray-700">Category</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
              >
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-gray-700">Level</span>
              <select
                value={form.level}
                onChange={(e) => setForm({ ...form, level: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
              >
                {LEVELS.map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
            <Input
              label="Price (USD, 0 = free)"
              type="number"
              min="0"
              step="0.01"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              error={errors.price}
            />
          </div>
        </section>

        <section className="rounded-xl border border-gray-200 p-6">
          <h2 className="font-display text-lg font-semibold text-gray-900">Thumbnail</h2>
          <div className="mt-4 max-w-md">
            <ImageUpload value={form.thumbnail} onChange={(url) => setForm({ ...form, thumbnail: url })} />
          </div>
        </section>

        <section className="space-y-6 rounded-xl border border-gray-200 p-6">
          <h2 className="font-display text-lg font-semibold text-gray-900">What students will learn</h2>
          <ListEditor
            label="Learning objectives"
            items={form.whatYouWillLearn}
            onChange={(v) => setForm({ ...form, whatYouWillLearn: v })}
            placeholder="e.g. Build and deploy a full-stack app"
          />
          <ListEditor
            label="Requirements"
            items={form.requirements}
            onChange={(v) => setForm({ ...form, requirements: v })}
            placeholder="e.g. Basic JavaScript knowledge"
          />
        </section>

        <section className="rounded-xl border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-gray-900">Curriculum</h2>
            <button type="button" onClick={addSection} className="flex items-center gap-1 text-sm font-semibold text-primary-700 hover:underline">
              <FiPlus size={14} /> Add section
            </button>
          </div>

          {form.sections.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500">No sections yet. Add a section to start building your curriculum.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {form.sections.map((section, sIdx) => (
                <div key={sIdx} className="rounded-lg border border-gray-200 p-4">
                  <div className="flex items-center gap-2">
                    <input
                      value={section.title}
                      onChange={(e) => updateSectionTitle(sIdx, e.target.value)}
                      className="flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-200"
                    />
                    <button type="button" onClick={() => removeSection(sIdx)} className="text-gray-400 hover:text-red-600">
                      <FiTrash2 size={14} />
                    </button>
                  </div>

                  <ul className="mt-3 space-y-2">
                    {section.lectures.map((lecture, lIdx) => (
                      <li key={lIdx} className="space-y-2 rounded-lg bg-gray-50 p-2">
                        <div className="flex items-center gap-2">
                        <input
                          value={lecture.title}
                          onChange={(e) => updateLecture(sIdx, lIdx, { title: e.target.value })}
                          className="flex-1 rounded border border-gray-200 px-2 py-1 text-xs"
                          placeholder="Lecture title"
                        />
                        <input
                          type="number"
                          min="0"
                          value={Math.round((lecture.duration || 0) / 60)}
                          onChange={(e) => updateLecture(sIdx, lIdx, { duration: Number(e.target.value) * 60 })}
                          className="w-16 rounded border border-gray-200 px-2 py-1 text-xs"
                          title="Minutes"
                        />
                        <span className="text-xs text-gray-400">min</span>
                        <label className="flex items-center gap-1 text-xs text-gray-500">
                          <input
                            type="checkbox"
                            checked={lecture.preview}
                            onChange={(e) => updateLecture(sIdx, lIdx, { preview: e.target.checked })}
                          />
                          Preview
                        </label>
                        <button type="button" onClick={() => removeLecture(sIdx, lIdx)} className="text-gray-400 hover:text-red-600">
                          <FiTrash2 size={13} />
                        </button>
                      </div>
                        <input
                          type="url"
                          value={lecture.videoUrl || ''}
                          onChange={(e) => updateLecture(sIdx, lIdx, { videoUrl: e.target.value })}
                          className="w-full rounded border border-gray-200 px-2 py-1 text-xs"
                          placeholder="Video URL (YouTube, Vimeo, or a direct .mp4 link)"
                          aria-label="Video URL"
                        />
                        </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => addLecture(sIdx)}
                    className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
                  >
                    <FiPlus size={12} /> Add lecture
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-gray-200 bg-white/95 p-4 shadow-lg backdrop-blur">
          <Button type="button" variant="secondary" onClick={() => navigate('/instructor/dashboard')} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="secondary" loading={saving} onClick={(e) => handleSave(e, 'draft')}>
            Save as draft
          </Button>
          <Button type="submit" loading={saving} onClick={(e) => handleSave(e, 'published')}>
            <FiCheck /> {form.status === 'published' ? 'Save & keep published' : 'Publish course'}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default CourseEditor;
