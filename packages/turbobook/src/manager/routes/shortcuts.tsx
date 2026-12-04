import { SettingsPage } from '../components/settings-page.tsx';
import { keyCaps, shortcuts, type ShortcutId } from '../shortcuts.ts';

/** Every shortcut there is, read from the same table the key listener uses. */
export default function Shortcuts() {
  return (
    <SettingsPage title="Keyboard shortcuts">
      <div className="mx-auto max-w-[600px] px-5 pt-12 pb-16">
        <h1 className="mt-0 mb-8 text-[28px] leading-10 font-bold">Keyboard shortcuts</h1>
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-left">
              <th className="pb-3 font-bold">Commands</th>
              <th className="w-20 pb-3 text-center font-bold">Shortcut</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(shortcuts) as ShortcutId[]).map((id) => (
              <tr key={id} className="border-border border-t">
                <td className="h-[45px]">{shortcuts[id].label}</td>
                <td>
                  <kbd className="border-input bg-background flex h-8 w-20 items-center justify-center rounded-md border font-sans text-[13px]">
                    {keyCaps(id)}
                  </kbd>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SettingsPage>
  );
}
