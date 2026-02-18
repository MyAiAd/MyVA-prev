import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type StatusVariant = 'default' | 'secondary' | 'destructive' | 'outline';

interface OverviewRowProps {
  title: string;
  description?: string;
  statusLabel?: string;
  statusVariant?: StatusVariant;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export function OverviewRow({
  title,
  description,
  statusLabel,
  statusVariant = 'secondary',
  actions,
  children,
  icon,
  className,
}: OverviewRowProps) {
  return (
    <div className={cn('rounded-xl border border-border/90 bg-card/70 p-3.5 shadow-sm', className)}>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          {icon ? (
            <div className="mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/70 bg-secondary/30 text-muted-foreground">
              {icon}
            </div>
          ) : null}
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-foreground">{title}</h4>
            {description ? <p className="text-xs leading-relaxed text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
          {statusLabel ? <Badge variant={statusVariant} className="h-6">{statusLabel}</Badge> : null}
          {actions}
        </div>
      </div>
      {children ? <div className="mt-2.5 border-t border-border pt-2.5">{children}</div> : null}
    </div>
  );
}
