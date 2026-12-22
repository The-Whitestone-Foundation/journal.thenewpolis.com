import { IdAttributePlugin, InputPathToUrlTransformPlugin, HtmlBasePlugin } from "@11ty/eleventy";
import { feedPlugin } from "@11ty/eleventy-plugin-rss";
import pluginSyntaxHighlight from "@11ty/eleventy-plugin-syntaxhighlight";
import pluginNavigation from "@11ty/eleventy-navigation";
// import { eleventyImageTransformPlugin } from "@11ty/eleventy-img";
import * as yaml from "js-yaml";
import markdownIt from "markdown-it";
import markdownItAnchor from "markdown-it-anchor";
import markdownItAttrs from 'markdown-it-attrs';
import markdownItFootnote from "markdown-it-footnote";
import pluginTOC from 'eleventy-plugin-toc';
import pluginFilters from "./_config/filters.js";
import { execSync } from "child_process";
import fs from "node:fs";

if (typeof globalThis.File === "undefined") {
  globalThis.File = class File extends Blob {
    constructor(parts, name, options = {}) {
      super(parts, options);
      this.name = String(name || "");
      this.lastModified = options.lastModified || Date.now();
    }
  };
}

const metadata = yaml.load(fs.readFileSync("./_data/metadata.yaml", "utf8")) || {};
const siteBaseUrl = String(metadata.url || "").trim().replace(/\/+$/, "");

/** @param {import("@11ty/eleventy").UserConfig} eleventyConfig */
export default async function(eleventyConfig) {
    // Pages without a date take it from Git. The default is when the file was created on disk,
    // which in a GitHub build is the build time, so every such page changed on every deploy.
    eleventyConfig.addDateParsing(function (date) {
        const file = this.page.inputPath;
        if (!date && !/\d{4}-\d{2}-\d{2}/.test(file) && fs.existsSync(file)) return "git Last Modified";
    });
    // Drafts, see also _data/eleventyDataSchema.js
    eleventyConfig.addPreprocessor("drafts", "*", (data, content) => {
        if(data.draft && process.env.ELEVENTY_RUN_MODE === "build") {
            return false;
        }
    });
    
    eleventyConfig.addDataExtension("yaml", (contents) => yaml.load(contents));

    // Copy the contents of the `public` folder to the output folder
    eleventyConfig.addPassthroughCopy({"./public/": "/"})
    eleventyConfig.addPassthroughCopy("./content/feed/pretty-atom-feed.xsl");
    eleventyConfig.addPassthroughCopy("src/archives/**/*.pdf");
    eleventyConfig.addPassthroughCopy("**/*.pdf");
    eleventyConfig.addPassthroughCopy({ "./public/citations/": "/citations/" });
    eleventyConfig.addPassthroughCopy({ "content/img": "img" });
    eleventyConfig.addPassthroughCopy("content/admin");

    // Watch files
    eleventyConfig.addWatchTarget("css/**/*.css");
    eleventyConfig.addWatchTarget("public/img/**/*");
    eleventyConfig.addWatchTarget("public/admin/**/*");
    eleventyConfig.addWatchTarget("public/citations/**/*");

    // Per-page bundles (CSS)
    eleventyConfig.addBundle("css", {
        toFileDirectory: "dist",
        bundleHtmlContentFromSelector: "style",
    });

    // Per-page bundles (JS)
    eleventyConfig.addBundle("js", {
    toFileDirectory: "dist",
    bundleHtmlContentFromSelector: "script[data-bundle]", 
});

    // Official plugins
    eleventyConfig.addPlugin(pluginSyntaxHighlight, {
        preAttributes: { tabindex: 0 }
    });

    eleventyConfig.addPlugin(pluginTOC, {
        tags: ['h2', 'h3', 'h4', 'h5'],
        id: 'toci', 
        class: 'list-group',
        ul: true,
        flat: true,
        wrapper: 'div'
    });
    

    let mdOptions = {
        html: true,
        breaks: true,
        linkify: true,
        typographer: true,
    };

    const md = new markdownIt(mdOptions)
        .use(markdownItAnchor, { 
            permalink: markdownItAnchor.permalink.headerLink(),
            permalinkClass: "direct-link",
            permalinkSymbol: "#"
        })
        .use(markdownItAttrs)
        .use(markdownItFootnote);

    eleventyConfig.setLibrary("md", md);

    eleventyConfig.addFilter("md", function (content) {
        return md.render(content);
    });

    eleventyConfig.addPlugin(pluginNavigation);
    eleventyConfig.addPlugin(HtmlBasePlugin);
    eleventyConfig.addPlugin(InputPathToUrlTransformPlugin);
	eleventyConfig.addWatchTarget("public/img/**/*");
    eleventyConfig.on("eleventy.after", () => {
        execSync(`npx pagefind --site _site --glob \"**/*.html\" --force-language en`, {
            encoding: "utf-8",
        });
    });
eleventyConfig.addFilter("getAuthorObj", (authorsCollection, authorKey) => {
        if (!authorKey || !authorsCollection) return null;
        return authorsCollection.find(author => {
            const key = author.data?.key || author.fileSlug;
            return key.toLowerCase() === String(authorKey).toLowerCase().trim();
        });
    });

    eleventyConfig.addFilter("getPostsByAuthor", (allPosts, authorKey) => {
        if (!allPosts || !authorKey) return [];
        const normalizedKey = String(authorKey).toLowerCase().trim();
        return allPosts.filter(post => {
            const authorField = post.data.author || post.data.authors;
            if (!authorField) return false;
            const postAuthors = Array.isArray(authorField) 
                ? authorField.map(a => String(a).toLowerCase().trim())
                : String(authorField).split(',').map(a => a.trim().toLowerCase());
            return postAuthors.includes(normalizedKey);
        });
    });

    eleventyConfig.addCollection("authors", function(collectionApi) {
        return collectionApi.getFilteredByGlob("content/authors/*.md").sort((a, b) => {
            const nameA = (a.data.name || a.data.title || "").toLowerCase();
            const nameB = (b.data.name || b.data.title || "").toLowerCase();
            return nameA.localeCompare(nameB);
        });
    });
    eleventyConfig.addPlugin(feedPlugin, {
        type: "atom", // or "rss", "json"
        outputPath: "/feed/feed.xml",
        stylesheet: "pretty-atom-feed.xsl",
        templateData: {
            eleventyNavigation: {
                key: "Feed",
                order: 4
            }
        },
        collection: {
            name: "posts",
            limit: 10,
        },
        metadata: {
            language: "en",
            title: metadata.title || "Journal New Polis",
            subtitle: metadata.description || "Journal feed",
            base: `${siteBaseUrl}/`,
            author: {
                name: metadata?.author?.name || metadata.title || "The New Polis"
            }
        }
    });

    // Image optimization
 //  eleventyConfig.addPlugin(eleventyImageTransformPlugin, {
 //      formats: ["avif", "webp", "auto"],
 //      failOnError: false,
 //      htmlOptions: {
 //          imgAttributes: {
 //              loading: "lazy",
 //              decoding: "async",
 //          }
 //      },
 //      sharpOptions: {
 //          animated: true,
 //      },
 //  });

    // Filters
    eleventyConfig.addPlugin(pluginFilters);

    // Passthrough copy for archives
    eleventyConfig.addPassthroughCopy({ "content/archives": "archives" });
    eleventyConfig.addPassthroughCopy("archives/**/*.pdf");

    eleventyConfig.addCollection("archivesIndex", function(collectionApi) {
        return collectionApi.getFilteredByGlob("content/archives/**/index.md");
    });

    eleventyConfig.addCollection("archiveArticles", function(collectionApi) {
        return collectionApi.getFilteredByGlob("content/archives/**/*.md")
            .filter(item => !String(item.inputPath || "").endsWith("/index.md"));
    });

    eleventyConfig.addCollection("fairEntries", function(collectionApi) {
        const archiveArticles = collectionApi.getFilteredByGlob("content/archives/**/*.md")
            .filter(item => !String(item.inputPath || "").endsWith("/index.md"));
        const blogPosts = collectionApi.getFilteredByGlob("content/blog/**/*.md");
        return [...archiveArticles, ...blogPosts].filter(item => item.url);
    });

    // IdAttributePlugin (dibiarkan jika Anda menggunakannya di tempat lain)
    eleventyConfig.addPlugin(IdAttributePlugin, {});

    // Shortcodes
    eleventyConfig.addShortcode("currentBuildDate", () => {
        return (new Date()).toISOString();
    });
    eleventyConfig.addShortcode("year", () => `${new Date().getFullYear()}`);

    // Enable passthrough copy behavior for dev server
    eleventyConfig.setServerPassthroughCopyBehavior("passthrough");

    // End of eleventyConfig function
};

export const config = {
    // Control which files Eleventy will process
    templateFormats: [
        "md",
        "njk",
        "html",
        "liquid",
        "11ty.js",
    ],

    // Template Engines
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",

    // Dir configuration
    dir: {
        input: "content",
        includes: "../_includes",
        data: "../_data",
        output: "_site"
    },

    // Optional items:
    // pathPrefix: "/",
};
