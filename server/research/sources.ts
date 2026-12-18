export type SourceType =
  | "website"
  | "directory"
  | "social_profile"
  | "social_post"
  | "document";
export const sourceLabels: Record<SourceType, string> = {
  website: "Website candidate",
  directory: "Directory / listing",
  social_profile: "Social profile",
  social_post: "Social post / video",
  document: "Document",
};
const social = [
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "youtu.be",
  "tiktok.com",
  "threads.net",
  "pinterest.com",
];
const directories = [
  "yelp.com",
  "nearfaith.com",
  "churchfinder.com",
  "faithstreet.com",
  "yellowpages.com",
  "mapquest.com",
  "tripadvisor.com",
  "superpages.com",
  "usa-churches.com",
  "localwiki.org",
  "learnofchrist.org",
];
const belongs = (host: string, domains: string[]) =>
  domains.some((d) => host === d || host.endsWith("." + d));
export function classifySource(
  url: string,
  title = "",
): { sourceType: SourceType; classificationReason: string } {
  const u = new URL(url),
    host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (
    /\.(pdf|docx?|xlsx?|pptx?|csv|jpe?g|png)(?:$|\/)/i.test(u.pathname) ||
    /\/print\/pdf\//i.test(u.pathname)
  )
    return {
      sourceType: "document",
      classificationReason:
        "Document or media URL; static HTML contact extraction is unsupported.",
    };
  if (belongs(host, social)) {
    const post =
      /\/(posts?|p|reels?|videos?|video|status|watch|shorts|pin)\b/i.test(
        u.pathname,
      ) ||
      host === "youtu.be" ||
      u.searchParams.has("story_fbid");
    return {
      sourceType: post ? "social_post" : "social_profile",
      classificationReason: post
        ? "Known social platform and post/video path."
        : "Known social platform; profile classification is heuristic.",
    };
  }
  if (
    belongs(host, directories) ||
    /(?:church|organization|business) director(?:y|ies)|churches near|best \d+ churches|list of churches|^churches in /i.test(
      title,
    )
  )
    return {
      sourceType: "directory",
      classificationReason:
        "Known listing service or directory-style title; this is a third-party source.",
    };
  return {
    sourceType: "website",
    classificationReason:
      "Not recognized as social, directory or document. Official organization ownership is not verified.",
  };
}
export function siteKey(url: string, sourceType?: SourceType) {
  const u = new URL(url);
  return (sourceType ?? classifySource(url).sourceType) === "website"
    ? u.hostname.toLowerCase().replace(/^www\./, "")
    : u.href;
}
