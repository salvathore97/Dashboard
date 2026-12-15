import React, { useState, useEffect } from 'react';
import { X, FolderPlus, Folder, AlertCircle } from 'lucide-react';
import { FolderItem } from '../types';
import { apiFetch } from '../utils/api';

interface FolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (folder: FolderItem, isEdit: boolean) => void;
  editingFolder?: FolderItem | null;
}

const FOLDER_COLORS = [
  { id: 'emerald', label: 'Esmeralda', bg: 'bg-emerald-500' },
  { id: 'sky', label: 'Azul', bg: 'bg-sky-500' },
  { id: 'purple', label: 'Morado', bg: 'bg-purple-500' },
  { id: 'amber', label: 'Ámbar', bg: 'bg-amber-500' },
  { id: 'rose', label: 'Rosa', bg: 'bg-rose-500' },
  { id: 'slate', label: 'Gris', bg: 'bg-slate-600' },
];

export const FolderModal: React.FC<FolderModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  editingFolder,
}) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState('emerald');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (editingFolder) {
        setName(editingFolder.name);
        setColor(editingFolder.color || 'emerald');
        setDescription(editingFolder.description || '');
      } else {
        setName('');
        setColor('emerald');
        setDescription('');
      }
      setError(null);
    }
  }, [isOpen, editingFolder]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('El nombre de la carpeta es obligatorio');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const isEdit = Boolean(editingFolder);
      const endpoint = isEdit ? `/api/folders/${editingFolder!.id}` : '/api/folders';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await apiFetch(endpoint, {
        method,
        body: JSON.stringify({
          name: name.trim(),
          color,
          description: description.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar carpeta');

      onSaved(data.folder, isEdit);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Error de conexión');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="relative w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 text-slate-900">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700">
              <FolderPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-950 tracking-tight">
                {editingFolder ? 'Editar Carpeta' : 'Nueva Carpeta'}
              </h2>
              <p className="text-xs text-slate-500">
                Organiza tus programas y servicios por proyecto o entorno.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nombre de la carpeta *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Producción, Homelab, Clientes..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:bg-white"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Color identificativo
            </label>
            <div className="flex items-center gap-2.5">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.id)}
                  title={c.label}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${c.bg} ${
                    color === c.id
                      ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <Folder className="w-4 h-4 text-white" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Descripción (opcional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Breve descripción de los programas aquí..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Guardando...' : editingFolder ? 'Guardar Cambios' : 'Crear Carpeta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
