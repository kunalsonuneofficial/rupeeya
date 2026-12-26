import { useCallback, useEffect, useState } from 'react';
import { Plus, Archive, RotateCcw } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { CategoryIcon, CATEGORY_ICON_MAP, CATEGORY_COLOR_MAP } from '../../components/characters/CategoryIcon';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { createCategory, fetchCategories, updateCategory } from '../../lib/api';

export function CategoriesPage() {
  const { profile } = useAuth();
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [name, setName] = useState('');
  const [iconKey, setIconKey] = useState('coffee');
  const [colorKey, setColorKey] = useState('emerald');
  const [saving, setSaving] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    let active = true;
    fetchCategories({ includeArchived: true })
      .then((cats) => {
        if (active) setCategories(cats);
      })
      .catch((err) => {
        if (active) toast.error(err.message);
      });
    return () => {
      active = false;
    };
  }, [toast, refreshTick]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await createCategory({ name, icon_key: iconKey, color_key: colorKey, created_by: profile.id });
      setName('');
      toast.success('Category added!');
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (cat) => {
    try {
      await updateCategory(cat.id, { is_archived: !cat.is_archived });
      toast.success(cat.is_archived ? 'Category restored.' : 'Category archived.');
      reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell title="Expense Categories" subtitle="Default & Custom" backTo="/details">
      <div className="space-y-5">
        <Card>
          <h2 className="mb-3 text-base font-black text-[var(--text-primary)]">Add Custom Category</h2>
          <form onSubmit={handleAdd} className="space-y-3">
            <Input
              label="Category Name"
              placeholder="e.g. Subscriptions, Gym, Coffee"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              required
            />
            <div>
              <p className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--text-secondary)]">Icon</p>
              <div className="flex flex-wrap gap-2">
                {Object.keys(CATEGORY_ICON_MAP).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIconKey(key)}
                    className={`cursor-pointer rounded-xl p-1 border-2 ${iconKey === key ? 'border-emerald-500' : 'border-transparent'}`}
                  >
                    <CategoryIcon iconKey={key} colorKey={colorKey} size="sm" />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--text-secondary)]">Color</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(CATEGORY_COLOR_MAP).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColorKey(key)}
                    style={{ backgroundColor: cfg.hex }}
                    className={`h-7 w-7 cursor-pointer rounded-full border-2 ${colorKey === key ? 'border-[var(--text-primary)] scale-110' : 'border-white'}`}
                  />
                ))}
              </div>
            </div>
            <Button type="submit" fullWidth icon={Plus} loading={saving}>Create Category</Button>
          </form>
        </Card>

        <div className="space-y-2.5">
          {categories.map((cat) => (
            <Card key={cat.id} padded={false} className={`flex items-center justify-between gap-3 p-3.5 ${cat.is_archived ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-3">
                <CategoryIcon iconKey={cat.icon_key} colorKey={cat.color_key} />
                <div>
                  <p className="text-sm font-extrabold text-[var(--text-primary)]">{cat.name}</p>
                  <p className="text-[11px] font-bold text-[var(--text-muted)]">
                    {cat.is_default ? 'Default category' : 'Custom category'}
                    {cat.is_archived ? ' • Archived' : ''}
                  </p>
                </div>
              </div>
              {!cat.is_default && (
                <Button size="sm" variant="ghost" icon={cat.is_archived ? RotateCcw : Archive} onClick={() => toggleArchive(cat)}>
                  {cat.is_archived ? 'Restore' : 'Archive'}
                </Button>
              )}
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
