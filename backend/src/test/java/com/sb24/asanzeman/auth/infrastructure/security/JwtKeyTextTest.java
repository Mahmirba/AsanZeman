package com.sb24.asanzeman.auth.infrastructure.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;

class JwtKeyTextTest {

    @TempDir
    Path dir;

    @Test
    void withoutALocationTheInlinePemIsUsed() {
        assertThat(JwtKeyText.privateKey("inline private", null)).isEqualTo("inline private");
        assertThat(JwtKeyText.publicKey("inline public", null)).isEqualTo("inline public");
    }

    @Test
    void aFileLocationWinsOverTheInlinePem() throws IOException {
        Path file = Files.writeString(dir.resolve("private.pem"), "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n");

        assertThat(JwtKeyText.privateKey("CHANGE_ME", new FileSystemResource(file)))
                .isEqualTo("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n");
    }

    @Test
    void thePublicKeyMayComeFromTheClasspath() {
        assertThat(JwtKeyText.publicKey("CHANGE_ME", new ClassPathResource("jwt/sample-public-key.pem")))
                .startsWith("-----BEGIN PUBLIC KEY-----");
    }

    @Test
    void thePrivateKeyMayNeverComeFromTheClasspath() {
        assertThatThrownBy(() -> JwtKeyText.privateKey("CHANGE_ME", new ClassPathResource("jwt/sample-public-key.pem")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.security.jwt.private-key-location").hasMessageContaining("classpath:");
    }

    @Test
    void aMissingFileIsNamed() {
        assertThatThrownBy(() -> JwtKeyText.publicKey("CHANGE_ME", new FileSystemResource(dir.resolve("none.pem"))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("azs.security.jwt.public-key-location does not exist")
                .hasMessageContaining("none.pem");
    }

    @Test
    void anUnreadableLocationIsNamed() throws IOException {
        Resource broken = mock(Resource.class);
        when(broken.exists()).thenReturn(true);
        when(broken.getDescription()).thenReturn("file [broken.pem]");
        when(broken.getContentAsString(java.nio.charset.StandardCharsets.US_ASCII)).thenThrow(new IOException("denied"));

        assertThatThrownBy(() -> JwtKeyText.privateKey("CHANGE_ME", broken)).isInstanceOf(UncheckedIOException.class)
                .hasMessageContaining("azs.security.jwt.private-key-location cannot be read: file [broken.pem]");
    }
}
