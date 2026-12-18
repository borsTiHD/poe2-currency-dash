export default defineAppConfig({
  ui: {
    colors: {
      primary: 'brass',
      success: 'verdigris',
      error: 'cinnabar',
      warning: 'amber',
      info: 'sky',
      neutral: 'umber'
    },
    card: {
      slots: {
        root: 'rounded-xs bg-elevated ring-1 ring-default divide-default'
      }
    },
    badge: {
      slots: {
        base: 'rounded-xs font-medium'
      },
      defaultVariants: {
        size: 'sm'
      }
    },
    button: {
      slots: {
        base: 'rounded-xs cursor-pointer'
      },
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
    },
    alert: {
      slots: {
        root: 'rounded-xs'
      }
    },
    tooltip: {
      slots: {
        content: 'rounded-xs'
      }
    }
  }
})
