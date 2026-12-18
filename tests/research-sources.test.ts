import test from "node:test";
import assert from "node:assert/strict";
import { classifySource, siteKey } from "../server/research/sources.ts";
test("research source types distinguish websites, listings, social profiles, posts and documents without claiming official ownership", () => {
  for (const [url, kind] of [
    ["https://ccbakersfield.com/leadership", "website"],
    ["https://www.yelp.com/search?cflt=churches", "directory"],
    ["https://www.nearfaith.com/churches/bakersfield", "directory"],
    ["https://www.facebook.com/churchname/", "social_profile"],
    ["https://www.facebook.com/churchname/posts/123", "social_post"],
    ["https://www.instagram.com/p/123/", "social_post"],
    ["https://youtube.com/watch?v=123", "social_post"],
    ["https://example.org/contacts.pdf", "document"],
  ])
    assert.equal(classifySource(url!).sourceType, kind);
  assert.match(
    classifySource("https://example.org").classificationReason,
    /not verified/,
  );
  assert.equal(
    classifySource("https://facebook.com.attacker.example").sourceType,
    "website",
  );
  assert.equal(
    siteKey("https://www.example.org/staff"),
    siteKey("https://example.org/about"),
  );
  assert.notEqual(
    siteKey("https://facebook.com/church1"),
    siteKey("https://facebook.com/church2"),
  );
});
