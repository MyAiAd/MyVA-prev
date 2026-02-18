import { Card, CardContent } from '@/components/ui/card';

interface OverviewTile {
  label: string;
  value: string | number;
  helpText?: string;
}

interface OverviewTilesProps {
  tiles: OverviewTile[];
}

export function OverviewTiles({ tiles }: OverviewTilesProps) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
      {tiles.map((tile) => (
        <Card key={tile.label} className="border-border/80 shadow-sm">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{tile.label}</p>
            <p className="mt-1.5 text-xl font-semibold text-foreground">{tile.value}</p>
            {tile.helpText ? <p className="mt-1 text-[11px] text-muted-foreground">{tile.helpText}</p> : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
