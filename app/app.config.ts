export default defineAppConfig({
  ui: {
    colors: {
      primary: 'amber',
      neutral: 'slate'
    },
    card: {
      slots: {
        root: 'rounded-xl shadow-sm'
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
