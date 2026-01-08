export interface CustomEmoji {
  id?: string;
  name: string; // The shortcode like ":archlinux:"
  url: string; // URL to the emoji image
  static_url?: string; // Optional static version
}
