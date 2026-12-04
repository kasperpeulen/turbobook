import { useLoaderData } from 'sb/manager';

import type { ControlsData } from './panel.loader.ts';

export default function ControlsPanel() {
  const { rows } = useLoaderData() as ControlsData;
  return (
    <table data-testid="controls">
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <td>{row.name}</td>
            <td>{row.description}</td>
            <td>{row.control}</td>
            <td>{JSON.stringify(row.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
