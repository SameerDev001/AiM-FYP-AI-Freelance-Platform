export interface NavItem {
  label: string
  path: string
}

export type UserRole = 'client' | 'developer' | 'admin' | 'guest'

export interface User {
  id: string
  email: string
  name: string
  role: UserRole
}
