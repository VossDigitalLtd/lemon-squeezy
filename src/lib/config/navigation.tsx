import { ReactElement } from 'react';
import {
  LayoutDashboard,
  Users,
  Settings,
  UtensilsCrossed,
  Tags,
  Globe,
  BarChart3,
  Star,
  Carrot,
  Trash2,
} from 'lucide-react';
import { features } from './app';

export interface NavLink {
  href: string;
  icon: ReactElement;
  label: string;
  exact?: boolean;
  minRole?: 'admin' | 'super_admin';
}

export const MAIN_NAV_LINKS: NavLink[] = [
  { href: '/admin', icon: <LayoutDashboard size={18} />, label: 'Dashboard', exact: true },
  { href: '/admin/recipes', icon: <UtensilsCrossed size={18} />, label: 'Recipes' },
  { href: '/admin/categories', icon: <Tags size={18} />, label: 'Categories' },
  { href: '/admin/ingredients', icon: <Carrot size={18} />, label: 'Ingredients' },
  { href: '/admin/featured', icon: <Star size={18} />, label: 'Recipe of the week' },
  { href: '/admin/reports', icon: <BarChart3 size={18} />, label: 'Reports' },
  { href: '/admin/trash', icon: <Trash2 size={18} />, label: 'Trash' },
  { href: '/admin/users', icon: <Users size={18} />, label: 'Users', minRole: 'admin' },
];

export interface AccountNavLink {
  href: string;
  label: string;
}

export const ACCOUNT_NAV_LINKS: AccountNavLink[] = [
  { href: '/account', label: 'Overview' },
  { href: '/account/recipe-box', label: 'Recipe box' },
  { href: '/account/shopping-list', label: 'Shopping list' },
  { href: '/account/menus', label: 'Saved menus' },
  { href: '/account/profile', label: 'Profile' },
  { href: '/account/security', label: 'Security' },
  { href: '/account/data', label: 'Data & privacy' },
];

export const FRONTEND_NAV_LINKS: AccountNavLink[] = [
  { href: '/recipes', label: 'Recipes' },
  { href: '/recipes?time=30', label: 'Quick meals' },
  { href: '/recipes?cuisine=cypriot', label: 'Cypriot' },
  // Seasonal: take out after Christmas, or swap for the next seasonal collection
  { href: '/recipes?season=christmas', label: 'Christmas' },
  { href: '/what-we-having', label: 'What We Having?' },
];

export const BOTTOM_NAV_LINKS: NavLink[] = [
  { href: '/', icon: <Globe size={18} />, label: 'View site', exact: true },
  { href: '/admin/settings', icon: <Settings size={18} />, label: 'Settings' },
  ...(features.developer
    ? []
    : []),
];
