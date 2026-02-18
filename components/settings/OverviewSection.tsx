import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface OverviewSectionProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function OverviewSection({ title, description, children, className }: OverviewSectionProps) {
  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Configuration</p>
        <CardTitle className="text-foreground">{title}</CardTitle>
        {description ? <CardDescription className="text-sm">{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-2.5 pt-0">{children}</CardContent>
    </Card>
  );
}
