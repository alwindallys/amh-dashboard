import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { cn } from '../../lib/utils'

export function ToggleGroup({
  className,
  ...props
}: Omit<ToggleGroupPrimitive.ToggleGroupSingleProps, 'type'>) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      className={cn('inline-flex rounded-lg bg-(--hover) p-1', className)}
      {...props}
    />
  )
}

export function ToggleGroupItem({ className, ...props }: ToggleGroupPrimitive.ToggleGroupItemProps) {
  return (
    <ToggleGroupPrimitive.Item
      className={cn(
        'rounded-md px-3 py-1.5 text-sm font-medium text-(--text-3) transition-colors data-[state=on]:bg-(--surface) data-[state=on]:text-(--text-h) data-[state=on]:shadow-sm',
        className,
      )}
      {...props}
    />
  )
}
