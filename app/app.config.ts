export default defineAppConfig({
  ui: {
    colors: {
      primary: 'amber',
      neutral: 'slate'
    },
    card: {
      slots: {
        root: 'rounded-xl bg-elevated ring-1 ring-default/70 shadow-sm dark:shadow-black/20'
      }
    },
    badge: {
      defaultVariants: {
        size: 'sm'
      }
    },
    button: {
      defaultVariants: {
        size: 'sm'
      }
    },
    input: {
      defaultVariants: {
        size: 'md'
      }
    },
    select: {
      defaultVariants: {
        size: 'md'
      }
    },
    selectMenu: {
      defaultVariants: {
        size: 'md'
      }
    }
  }
})
