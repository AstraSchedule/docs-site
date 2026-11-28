import * as path from 'node:path';
import { defineConfig } from '@rspress/core';
import mermaid from 'rspress-plugin-mermaid';
import { pluginGiscus } from 'rspress-plugin-giscus';
import { pluginSitemap } from '@rspress/plugin-sitemap';
import glossaryLinks from './plugins/glossary-links';

export default defineConfig({
  root: path.join(__dirname, 'docs'),
  title: 'AstraSchedule',
  icon: 'https://static.khbit.cn/2026/09/b179a9ca48077ef92e5aea63c3bfa080.png',
  logo: 'https://static.khbit.cn/2026/09/b179a9ca48077ef92e5aea63c3bfa080.png',
  logoText: '星程课表 · AstraSchedule',
  themeConfig: {
    socialLinks: [
      {
        icon: 'github',
        mode: 'link',
        content: 'https://github.com/AstraSchedule/desktop',
      },
    ],
  },
  lang: 'zh',
  llms: true,
  markdown: {
    remarkPlugins: [[glossaryLinks, { dir: path.join(__dirname, 'docs', 'glossary') }]],
  },
  plugins: [
    mermaid(),
    pluginGiscus({
      repo: 'AstraSchedule/desktop',
      repoId: 'R_kgDOLu9Xeg',
      category: 'Giscus',
      categoryId: 'DIC_kwDOLu9Xes4C-nET',
    }),
    pluginSitemap({
      siteUrl: 'https://getastra.cn',
    }),
  ],
  head: [
    '<meta name="baidu-site-verification" content="codeva-QyMSxtlR6S" />'
  ]
});
