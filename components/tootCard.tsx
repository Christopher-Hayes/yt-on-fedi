"use client";

import parse, {
  DOMNode,
  Element,
  HTMLReactParserOptions,
  Text,
  domToReact,
} from "html-react-parser";
import { convertMentionUrl } from "@/util/helpers";
import type { SimplePost, SimpleActor } from "@/util/fetchPost";
import EmojiText from "@/components/emojiText";
import TimeSince from "@/components/timeSince";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

/**
 * Escape special regex characters in a string
 */
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Simplified link component for cards
function CardLink({
  children,
  href,
  isHashtag = false,
}: {
  children: React.ReactNode;
  href: string;
  isHashtag?: boolean;
}) {
  return (
    <a
      className={`text-primary hover:text-primary/80 underline decoration-1 underline-offset-2 outline-none ${isHashtag ? "" : "line-clamp-2"
        }`}
      href={href}
      target={href.startsWith("/") ? "_self" : "_blank"}
      rel={href.startsWith("/") ? undefined : "noopener noreferrer"}
    >
      {children}
    </a>
  );
}

// Condensed toot card component for displaying in lists
export default function TootCard({
  post,
  author,
}: {
  post: SimplePost;
  author: SimpleActor;
}) {
  const username = `@${author.preferredUsername?.toString()}`;
  const server = typeof author.url === "string" ? new URL(author.url).host : "";
  const fullIdentifier = `${username}@${server}`;

  // Options for parsing HTML content with simplified styling
  const options: HTMLReactParserOptions = {};
  options.replace = (domNode: DOMNode, index: number) => {
    if (domNode instanceof Element) {
      const { attribs, tagName, children } = domNode;

      if (attribs && tagName === "a") {
        // Recursively get innerText on children to compute the length of the text
        let linkText = "";

        const getInnerText = (children: DOMNode[]) => {
          for (const child of children) {
            if (child instanceof Text) {
              linkText += child.data;
            } else if (child instanceof Element) {
              getInnerText(child.children as DOMNode[]);
            }
          }
        };

        getInnerText(children as DOMNode[]);

        // Check if this is a hashtag link
        const isHashtag = linkText.startsWith("#");
        let finalHref = attribs.href;

        if (isHashtag) {
          const hashtagText = encodeURIComponent(linkText.slice(1)); // Remove # and encode
          finalHref = server
            ? `/hashtag/${hashtagText}?server=${encodeURIComponent(server)}`
            : `/hashtag/${hashtagText}`;
        } else {
          // Check if this is a mention link and convert to internal profile link
          finalHref = convertMentionUrl(attribs.href, linkText, attribs.class);
        }

        return (
          <CardLink key={index} href={finalHref} isHashtag={isHashtag}>
            {domToReact(children as DOMNode[], options)}
          </CardLink>
        );
      } else if (tagName === "p") {
        return (
          <p className="mb-2 text-sm leading-relaxed">
            {domToReact(children as DOMNode[], options)}
          </p>
        );
      }
    } else if (domNode instanceof Text) {
      return <span>{domNode.data}</span>;
    }
  };

  let contentHtml = post?.content?.toString() ?? "";

  // Process emojis in content if available
  if (post.emojis && post.emojis.length > 0) {
    post.emojis.forEach((emoji) => {
      const imgTag = `<img src="${emoji.url}" alt="${emoji.name}" title="${emoji.name}" class="inline-emoji" style="display: inline; height: 1.2em; width: auto; vertical-align: text-top; margin: 0 0.1em;" loading="lazy" />`;
      contentHtml = contentHtml.replace(
        new RegExp(escapeRegExp(emoji.name), "g"),
        imgTag,
      );
    });
  }

  const contentsReact = parse(contentHtml, options);

  // Generate the correct URL format for the post route
  const generatePostUrl = (url: string | undefined) => {
    if (!url) {
      return "";
    }

    try {
      const postUrl = new URL(url);
      const host = postUrl.host;
      const pathname = postUrl.pathname;
      return `/post/${host}${pathname}`;
    } catch (error) {
      console.error("Error generating post URL:", error, "from URL:", url);
      return "";
    }
  };

  return (
    <Card className="max-w-sm hover:shadow-lg transition-shadow">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-3">
          <Avatar>
            <AvatarImage src={author.avatarUrl} alt={author.name?.toString() ?? "User"} />
            <AvatarFallback>{author.name?.toString()?.charAt(0) ?? "?"}</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <Link
              href={`/profile/${encodeURIComponent(fullIdentifier)}`}
              className="font-medium hover:text-primary outline-none truncate block"
            >
              <EmojiText
                text={author.name?.toString() || ""}
                emojis={author.emojis}
              />
            </Link>
            <p className="text-xs text-muted-foreground truncate">{fullIdentifier}</p>
          </div>
          <a
            href={post.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted-foreground hover:text-foreground outline-none flex-shrink-0"
          >
            <TimeSince publishedDate={post.published} />
          </a>
        </div>
      </CardHeader>

      <CardContent className="pb-3">
        <div className="relative max-h-20 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-card z-10 pointer-events-none" />
          {contentsReact}
        </div>
      </CardContent>

      <Separator />

      <CardFooter className="pt-3">
        <Link
          href={generatePostUrl(post.url)}
          className="text-xs text-primary hover:text-primary/80 hover:underline outline-none inline-flex items-center gap-1"
        >
          Read toot <ArrowRight className="h-3 w-3" />
        </Link>
      </CardFooter>
    </Card>
  );
}
