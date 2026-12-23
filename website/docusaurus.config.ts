import path from 'node:path';
import type { Options as PluginContentDocsOptions } from '@docusaurus/plugin-content-docs';
import type { Options as PresetClassicOptions, ThemeConfig } from '@docusaurus/preset-classic';
import type { Config } from '@docusaurus/types';
import type { PluginOptions as LlmsTxtPluginOptions } from '@signalwire/docusaurus-plugin-llms-txt';
import type { PluginOptions as DocusaurusPluginTypedocOptions } from 'docusaurus-plugin-typedoc';
import { themes } from 'prism-react-renderer';
import rehypeRaw from 'rehype-raw';
import type { TypeDocOptions } from 'typedoc';
import { discordLink } from './src/constants';
import { llmsApiPlugin } from './src/plugins/llms-api';
import remarkPluginPkgMgr from './src/plugins/pkg-mgr';
import { rehypeLlmsCleanup } from './src/plugins/rehype-llms-cleanup';
import { remarkPluginImport } from './src/plugins/remark-plugin-import';

// TypeDoc JSON (emitted w/ API markdown) → `llms-api.txt`
const typedocJsonPath = './api/.typedoc.json';

// Lite build: omit generated API docs (lower bundling memory)
const skipApiDocs = !!process.env.RQB_SKIP_API_DOCS;

const config: Config = {
  title: 'React Query Builder',
  tagline:
    'The most complete query builder solution for React. Fully customizable, framework-friendly, and fluent in 20+ query languages.',
  url: 'https://react-querybuilder.js.org',
  baseUrl: '/',
  // Old versioned docs (v3-v5) are excluded from the build by default (see `onlyIncludeVersions`
  // below), which causes known dead links from migrate.mdx files that reference them. Only
  // enforce strict broken-link checking when those versions are included in the build.
  onBrokenLinks: process.env.RQB_ALL_VERSIONS && !skipApiDocs ? 'throw' : 'warn',
  markdown: { hooks: { onBrokenMarkdownLinks: 'warn' } },
  favicon: 'img/react-querybuilder.png',
  organizationName: 'react-querybuilder',
  projectName: 'react-querybuilder.github.io',
  trailingSlash: false,
  deploymentBranch: 'gh-pages',
  clientModules: [
    path.resolve('./static/js/debug.js'),
    path.resolve('./static/js/loadRqbUtils.js'),
    path.resolve('./static/js/console.js'),
  ],
  future: {
    faster: true,
    v4: true,
  },
  plugins: [
    // No BOM/@charset; mid-bundle BOM drops 1st rule of sheet (e.g. bootstrap-icons @font-face)
    ['docusaurus-plugin-sass', { sassOptions: { charset: false } }],
    [
      '@docusaurus/plugin-client-redirects',
      {
        fromExtensions: ['html', 'htm'],
        toExtensions: ['exe', 'zip'],
        redirects: [
          {
            from: '/react-querybuilder',
            to: '/demo',
          },
        ],
      },
    ],
    () => ({
      name: 'rqb-crypto-fallback',
      configureWebpack: () => ({
        resolve: {
          fallback: {
            crypto: require.resolve('crypto-browserify'),
            stream: require.resolve('stream-browserify'),
          },
        },
      }),
    }),
    async (_context, _options) => ({
      name: 'docusaurus-tailwindcss',
      configurePostCss: postcssOptions => {
        postcssOptions.plugins.push(
          require.resolve('@tailwindcss/postcss'),
          require('postcss-prefix-selector')({
            prefix: '.rqb-tremor',
            includeFiles: [/rqb-tremor.css/],
          }),
          require('postcss-prefix-selector')({
            prefix: '.rqb-prime',
            includeFiles: [/rqb-prime.css/],
          }),
          require.resolve('../utils/devapp/postcss-scoped-donut')
        );
        return postcssOptions;
      },
    }),
    // () => ({
    //   // This is not actually used, only here just in case
    //   name: 'rqb-wp5-raw-loader',
    //   configureWebpack: () => ({
    //     module: { rules: [{ resourceQuery: /raw/, type: 'asset/source' }] },
    //   }),
    // }),
    process.env.RQB_TYPEDOC_DONE || skipApiDocs
      ? null
      : [
          'docusaurus-plugin-typedoc',
          {
            entryPointStrategy: 'packages',
            entryPoints: ['../packages/*'],
            // MCP server: CLI package, no public API docs
            exclude: ['../packages/mcp'],
            // Option added by `patches/typedoc-ts7@*.patch`
            tsserverPath: '../node_modules/.bin/tsrs',
            out: './api',
            json: typedocJsonPath,
            cleanOutputDir: false,
            includeVersion: true,
            name: 'React Query Builder API',
            readme: 'none',
            textContentMappings: {
              'title.indexPage': 'React Query Builder API',
              'title.memberPage': '{name}',
              'footer.text':
                ':::caution\n\nAPI documentation is generated from the latest commit on the [`main` branch](https://github.com/react-querybuilder/react-querybuilder/tree/main). It may be somewhat inconsistent with official releases of React Query Builder.\n\n:::',
            },
            enumMembersFormat: 'table',
            parametersFormat: 'table',
            propertiesFormat: 'list',
            indexFormat: 'table',
            sidebar: {
              autoConfiguration: true,
              deprecatedItemClassName: 'deprecated',
              pretty: true,
              typescript: false,
            },
            sortEntryPoints: true,
            hideGroupHeadings: true,
            pretty: true,
            expandObjects: true,
            expandParameters: true,
            strikeDeprecatedPageTitles: true,
            // Converter options (excludeExternals/externalPattern) only apply per-package via
            // packageOptions in packages mode; top-level placement is silently ignored.
            packageOptions: {
              excludeExternals: true,
              externalPattern: [
                '**/@types/react/**',
                '**/styled-system/generated/system.gen.d.ts',
                '**/styled-system/generated/conditions.gen.d.ts',
                '**/@mui/material/ButtonBase/ButtonBase.d.mts',
                '**/@mantine/core/lib/core/Box/**',
                '**/@mantine/core/lib/core/styles-api/styles-api.types.d.ts',
                '**/primereact/tooltip/tooltipoptions.d.ts',
              ],
            },
            plugin: ['typedoc-plugin-frontmatter', './api-gitkeep.mjs'],
          } satisfies Partial<DocusaurusPluginTypedocOptions & TypeDocOptions>,
        ],
    skipApiDocs
      ? null
      : [
          'content-docs',
          {
            id: 'api',
            path: 'api',
            routeBasePath: 'api',
            editUrl: 'https://github.com/react-querybuilder/react-querybuilder/edit/main/website/',
            showLastUpdateAuthor: true,
            showLastUpdateTime: true,
            versions: { current: { label: 'Latest' } },
            breadcrumbs: false,
            sidebarPath: require.resolve('./sidebar-api.js'),
          } satisfies PluginContentDocsOptions,
        ],
    process.env.CI && !skipApiDocs ? llmsApiPlugin({ jsonPath: typedocJsonPath }) : null,
    process.env.CI
      ? [
          '@signalwire/docusaurus-plugin-llms-txt',
          {
            siteTitle: 'React Query Builder documentation and demos',
            siteDescription:
              'Comprehensive guide to the React Query Builder component library and associated packages',
            optionalLinks: [
              {
                title: 'GitHub repository',
                url: 'https://github.com/react-querybuilder/react-querybuilder',
              },
              { title: 'Discord server', url: 'https://discord.gg/MnAQWyUtEg' },
              {
                title: 'Agent skill (SKILL.md)',
                url: 'https://github.com/react-querybuilder/react-querybuilder/tree/main/skills/react-querybuilder',
                description:
                  'Install: `npx skills add react-querybuilder/react-querybuilder --skill react-querybuilder`. Also shipped in `node_modules/react-querybuilder/skills/` and `node_modules/@react-querybuilder/core/skills/`.',
              },
              {
                title: 'API index (llms-api.txt)',
                url: 'https://react-querybuilder.js.org/llms-api.txt',
                description: 'Every exported symbol of every package, one line each.',
              },
              {
                title: 'MCP server (@react-querybuilder/mcp)',
                url: 'https://www.npmjs.com/package/@react-querybuilder/mcp',
                description:
                  'Stdio MCP server (`npx -y @react-querybuilder/mcp`): format/parse/convert/validate queries, JSON Schema, docs search.',
              },
            ],
            depth: 2,
            content: {
              includeVersionedDocs: false,
              enableLlmsFullTxt: true,
              beforeDefaultRehypePlugins: [rehypeLlmsCleanup],
              excludeRoutes: [
                '/api/**',
                '/docs/api/**',
                '/docs/category/**',
                '/docs/changelog',
                '/docs/migrate',
                '/docs/tips/styling',
                '/docs/umd',
                '/search',
              ],
              routeRules: [
                { route: '/docs/**', categoryName: 'Documentation' },
                { route: '/docs/components/**', categoryName: 'Components' },
                { route: '/docs/styling/**', categoryName: 'Styling' },
                { route: '/docs/utils/**', categoryName: 'Utilities' },
                { route: '/docs/tips/**', categoryName: 'Tips and Tricks' },
                {
                  route:
                    '/docs/{intro,ai,buildless,compat,typescript,migrate,dnd,datetime,expr,rules-engine}',
                  categoryName: 'Miscellaneous',
                  depth: 1,
                },
              ],
            },
            includeOrder: ['Components', 'Styling', 'Utilities', 'Tips and Tricks'],
          } satisfies LlmsTxtPluginOptions,
        ]
      : null,
  ],
  presets: [
    [
      '@docusaurus/preset-classic',
      {
        docs: {
          beforeDefaultRemarkPlugins: [remarkPluginImport],
          remarkPlugins: [[remarkPluginPkgMgr, { sync: true }]],
          rehypePlugins: [
            [
              rehypeRaw,
              {
                passThrough: [
                  'mdxFlowExpression',
                  'mdxjsEsm',
                  'mdxJsxFlowElement',
                  'mdxJsxTextElement',
                  'mdxTextExpression',
                ],
              },
            ],
          ],
          sidebarPath: require.resolve('./sidebars.js'),
          editUrl: 'https://github.com/react-querybuilder/react-querybuilder/edit/main/website/',
          versions: {
            3: { label: 'v3' },
            4: { label: 'v4' },
            5: { label: 'v5' },
            6: { label: 'v6' },
            8: { label: 'v8' },
            current: { label: 'Next' },
          },
          // v3-v5 are archived versions that rarely change. Excluding them from the default
          // build keeps local/PR builds fast. Set RQB_ALL_VERSIONS=true to include them (used
          // for the `main`-branch deploy build, or manually via `bun run website:build:full`).
          onlyIncludeVersions: process.env.RQB_ALL_VERSIONS ? undefined : ['current', '6', '8'],
        },
        // blog: {
        //   showReadingTime: true,
        //   editUrl:
        //     'https://github.com/react-querybuilder/react-querybuilder/edit/main/website/',
        // },
        blog: false,
        theme: {
          customCss: require.resolve('./src/css/custom.css'),
        },
        gtag: {
          trackingID: 'G-7VHBQ0YBTJ',
        },
      } satisfies PresetClassicOptions,
    ],
  ],

  stylesheets: ['https://rsms.me/inter/inter.css'],

  themeConfig: {
    algolia: {
      appId: '1ECMJ15RQA',
      apiKey: '359cf32327b9778459b13f4631f71027',
      indexName: 'react-querybuilder',
      // askAi: '8xc5m0aWo7qq',
      // contextualSearch: true,
      // searchParameters: {},
    },
    docs: {
      sidebar: {
        hideable: true,
      },
    },
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'React Query Builder',
      logo: {
        alt: 'React Query Builder Logo',
        src: 'img/react-querybuilder.svg',
      },
      items: [
        {
          type: 'doc',
          docId: 'components/querybuilder',
          position: 'right',
          label: 'Docs',
        },
        {
          to: '/demo',
          label: 'Demo',
          position: 'right',
        },
        ...(skipApiDocs ? [] : [{ to: '/api', label: 'API', position: 'right' as const }]),
        // {to: '/blog', label: 'Blog', position: 'right'},
        {
          type: 'docsVersionDropdown',
          position: 'right',
        },
        {
          href: 'https://github.com/react-querybuilder/react-querybuilder',
          'aria-label': 'GitHub repository',
          position: 'right',
          className: 'header-github-link',
        },
        {
          to: '/discord',
          'aria-label': 'Discord server',
          position: 'right',
          className: 'header-discord-link',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          items: [
            {
              label: 'Getting started',
              to: '/docs/intro',
            },
            {
              label: 'Components',
              to: '/docs/components/querybuilder',
            },
            {
              label: 'Tips & Tricks',
              to: '/docs/category/tips--tricks',
            },
            {
              label: 'Showcase',
              to: '/demo',
            },
            {
              label: 'Changelog',
              to: '/docs/changelog',
            },
          ],
        },
        {
          items: [
            // {
            //   label: 'Blog',
            //   to: '/blog',
            // },
            {
              label: 'GitHub',
              href: 'https://github.com/react-querybuilder/react-querybuilder',
            },
            {
              label: 'Discord',
              href: discordLink,
            },
            {
              label: 'npm',
              href: 'https://www.npmjs.com/package/react-querybuilder',
            },
            {
              label: 'Support ♥',
              href: 'https://github.com/sponsors/jakeboone02',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} React Query Builder authors. Built with Docusaurus.<br><br><a href="https://www.netlify.com"><img src="https://www.netlify.com/assets/badges/netlify-badge-dark.svg" alt="Deploys by Netlify" /></a>`,
    },
    prism: {
      theme: themes.github,
      darkTheme: themes.dracula,
      additionalLanguages: ['diff', 'json', 'mongodb', 'scss'],
    },
  } satisfies ThemeConfig,
};

export default config;
