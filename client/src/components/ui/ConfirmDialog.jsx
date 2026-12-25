import { AnimatePresence, motion } from 'framer-motion';
import { FiAlertTriangle } from 'react-icons/fi';
import Button from './Button';

// Professional replacement for window.confirm() on destructive actions.
// Controlled component: parent owns `open` state and passes an async onConfirm.
const ConfirmDialog = ({
  open,
  title = 'Are you sure?',
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={!loading ? onCancel : undefined}
          className="absolute inset-0 bg-gray-900/50 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 8 }}
          transition={{ duration: 0.15 }}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
        >
          <div className={`flex h-11 w-11 items-center justify-center rounded-full ${danger ? 'bg-red-100 text-red-600' : 'bg-primary-100 text-primary-600'}`}>
            <FiAlertTriangle size={20} />
          </div>
          <h2 id="confirm-dialog-title" className="mt-4 font-display text-lg font-semibold text-gray-900">
            {title}
          </h2>
          {description && <p className="mt-2 text-sm leading-relaxed text-gray-500">{description}</p>}

          <div className="mt-6 flex justify-end gap-3">
            <Button variant="ghost" onClick={onCancel} disabled={loading}>
              {cancelLabel}
            </Button>
            <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
              {confirmLabel}
            </Button>
          </div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export default ConfirmDialog;
