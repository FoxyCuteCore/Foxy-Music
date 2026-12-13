import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import ArtistAlbumLinks from "./ArtistAlbumLinks";

describe("ArtistAlbumLinks", () => {
  it("links the credited artist and the album (by album artist) to their pages", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ArtistAlbumLinks song={{ artist: "Foxy, Kit", album: "100% Fox/Kit", albumArtist: "AC/DC" }} />
      </MemoryRouter>,
    );
    expect(html).toContain('href="/artists/Foxy%2C%20Kit"');
    expect(html).toContain('href="/albums/AC%2FDC/100%25%20Fox%2FKit"');
  });
});
