import type { ComponentProps } from 'react';
import { ArrowDown, ArrowUp, Columns3, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/cn';
import { COLUMN_INFO } from '../../config/columns';
import { useStore } from '../../lib/store';
import { DEFAULT_TABLE_LAYOUT, moveColumn, setColumnVisible, tableLayoutStore } from '../../state/tableLayout';
import { Popover } from '../ui/Popover';

/** The menu button, with the number of hidden columns. */
function columnsTrigger(hiddenCount: number): ComponentProps<typeof Popover>['trigger'] {
  return (props, open) => (
    <button
      type="button"
      {...props}
      className={cn('pill', hiddenCount > 0 && 'is-on', open && 'is-open')}
    >
      <Columns3 size={14} aria-hidden />
      Columns
      {hiddenCount > 0 && <span className="text-subtle">({hiddenCount} hidden)</span>}
    </button>
  );
}

/** Show, hide and reorder columns. Keyboard alternative to dragging headers. */
export function ColumnsMenu() {
  const prefs = useStore(tableLayoutStore);
  const hiddenCount = prefs.columnOrder.filter((id) => prefs.columnVisibility[id] === false).length;

  return (
    <Popover
      label="Columns"
      align="end"
      className="w-72"
      trigger={columnsTrigger(hiddenCount)}
    >
      {() => (
        <div className="p-1.5">
          <ul className="max-h-[60vh] overflow-auto">
            {prefs.columnOrder.map((id, index) => {
              const info = COLUMN_INFO[id];
              const visible = prefs.columnVisibility[id] !== false;
              return (
                <li key={id} className="menu-item flex items-center gap-1 py-0 pr-1">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-(--accent)"
                      checked={visible}
                      disabled={!info.hideable}
                      onChange={(event) => setColumnVisible(id, event.target.checked)}
                    />
                    <span className={cn('truncate', !visible && 'text-subtle')}>{info.label}</span>
                  </label>
                  <button
                    type="button"
                    aria-label={`Move ${info.label} left`}
                    disabled={index === 0}
                    onClick={() => moveColumn(id, -1)}
                    className="icon-btn icon-btn-sm"
                  >
                    <ArrowUp size={13} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${info.label} right`}
                    disabled={index === prefs.columnOrder.length - 1}
                    onClick={() => moveColumn(id, 1)}
                    className="icon-btn icon-btn-sm"
                  >
                    <ArrowDown size={13} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-1 flex items-center justify-between border-t border-line px-1.5 pt-1.5">
            <span className="text-label text-subtle">Drag a header to move it, drag its edge to resize.</span>
            <button
              type="button"
              onClick={() => tableLayoutStore.set(DEFAULT_TABLE_LAYOUT())}
              className="btn btn-link btn-sm gap-1"
            >
              <RotateCcw size={12} aria-hidden />
              Reset
            </button>
          </div>
        </div>
      )}
    </Popover>
  );
}
