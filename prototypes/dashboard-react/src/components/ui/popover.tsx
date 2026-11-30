import { Popover as PopoverPrimitive } from 'radix-ui'
import { cn } from '../../lib/utils'

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger

// Scales in from the trigger (Radix sets the origin). Motion is in index.css so reduced motion can drop it.
export function PopoverContent({ className, sideOffset = 8, ...props }: PopoverPrimitive.PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        sideOffset={sideOffset}
        collisionPadding={12}
        className={cn(
          'pop-in z-50 w-60 origin-(--radix-popover-content-transform-origin) rounded-2xl border border-(--border) bg-(--surface) p-2 shadow-xl outline-none',
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}
