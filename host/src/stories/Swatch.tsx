export interface SwatchProps {
  /** The color the swatch shows */
  color: string;
  /** The name printed under the swatch */
  name: string;
  /** How tall the swatch is, in pixels */
  height?: number;
}

/** A block of one color with its name. The docs page of this component has 24 stories: a page of many frames. */
export const Swatch = ({ color, name, height = 48 }: SwatchProps) => (
  <figure style={{ margin: 0, font: '14px system-ui', width: 220 }}>
    <div style={{ background: color, height, borderRadius: 6 }} />
    <figcaption style={{ marginTop: 6 }}>
      {name} <code>{color}</code>
    </figcaption>
  </figure>
);
