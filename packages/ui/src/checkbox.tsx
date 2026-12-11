import * as React from 'react';
import { cn } from './utils';

export const Checkbox = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      type="checkbox"
      className={cn('size-4 rounded border-input accent-primary focus-visible:ring-2 focus-visible:ring-ring', className)}
      {...props}
    />
  ),
);
Checkbox.displayName = 'Checkbox';
