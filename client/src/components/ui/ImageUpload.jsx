import { useRef, useState } from 'react';
import { FiUploadCloud, FiX, FiImage, FiRefreshCw } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../services/api';

const MAX_SIZE_MB = 5;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Uploads to POST /api/uploads/thumbnail and reports the hosted URL back via onChange.
// Shows a local object-URL preview immediately, then swaps in the real URL once the
// upload resolves, so the UI never feels like it's waiting on the network.
const ImageUpload = ({ value, onChange, label = 'Course thumbnail' }) => {
  const inputRef = useRef(null);
  const [preview, setPreview] = useState(value || '');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const validate = (file) => {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error('Please upload a JPG, PNG, or WEBP image');
      return false;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      toast.error(`Image must be smaller than ${MAX_SIZE_MB}MB`);
      return false;
    }
    return true;
  };

  const handleFile = async (file) => {
    if (!file || !validate(file)) return;

    const localUrl = URL.createObjectURL(file);
    setPreview(localUrl);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('thumbnail', file);
      const { data } = await api.post('/uploads/thumbnail', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPreview(data.url);
      onChange(data.url);
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed. Please try a different image.');
      setPreview(value || '');
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = (e) => {
    e.stopPropagation();
    setPreview('');
    onChange('');
  };

  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>

      <div
        onClick={() => !uploading && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        className={`group relative flex aspect-video w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition-colors ${
          dragOver ? 'border-primary-500 bg-primary-50' : 'border-gray-300 bg-gray-50 hover:border-primary-400 hover:bg-primary-50/50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        {preview ? (
          <>
            <img src={preview} alt="Course thumbnail preview" className="h-full w-full object-cover" />
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/0 opacity-0 transition-all group-hover:bg-black/40 group-hover:opacity-100">
              <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-gray-800">
                <FiRefreshCw size={14} /> Replace
              </span>
              <button
                onClick={handleRemove}
                className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <FiX size={14} /> Remove
              </button>
            </div>
            {uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <span className="h-8 w-8 animate-spin rounded-full border-4 border-white/30 border-t-white" />
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-100 text-primary-600">
              <FiUploadCloud size={20} />
            </span>
            <p className="text-sm font-medium text-gray-700">Click to upload or drag and drop</p>
            <p className="text-xs text-gray-400">JPG, PNG, or WEBP — up to {MAX_SIZE_MB}MB. Recommended 1280×720.</p>
          </div>
        )}
      </div>

      {!preview && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-400">
          <FiImage size={13} /> A clear, high-contrast thumbnail improves click-through in the catalog.
        </p>
      )}
    </div>
  );
};

export default ImageUpload;
