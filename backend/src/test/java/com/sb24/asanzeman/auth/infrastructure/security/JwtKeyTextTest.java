package com.sb24.asanzeman.auth.infrastructure.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;

class JwtKeyTextTest {

    @Test
    void bothKeysAreReadFromTheJarAndMakeAWorkingPair() {
        assertThat(JwtKeyText.privateKey()).startsWith("-----BEGIN PRIVATE KEY-----");
        assertThat(JwtKeyText.publicKey()).startsWith("-----BEGIN PUBLIC KEY-----");
        assertThat(JwtKeys.privateKey(JwtKeyText.privateKey()).getModulus())
                .isEqualTo(JwtKeys.publicKey(JwtKeyText.publicKey()).getModulus());
    }

    @Test
    void aMissingKeyIsNamed() {
        assertThatThrownBy(() -> JwtKeyText.read(new ClassPathResource("jwt/none.pem")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("jwt/none.pem").hasMessageContaining("missing from the jar");
    }

    @Test
    void anUnreadableKeyIsNamed() throws IOException {
        Resource broken = mock(Resource.class);
        when(broken.exists()).thenReturn(true);
        when(broken.getDescription()).thenReturn("class path resource [jwt/broken.pem]");
        when(broken.getContentAsString(StandardCharsets.US_ASCII)).thenThrow(new IOException("denied"));

        assertThatThrownBy(() -> JwtKeyText.read(broken)).isInstanceOf(UncheckedIOException.class)
                .hasMessageContaining("jwt/broken.pem").hasMessageContaining("cannot be read");
    }
}
