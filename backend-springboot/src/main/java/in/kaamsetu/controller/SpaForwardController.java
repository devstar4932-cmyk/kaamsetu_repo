package in.kaamsetu.controller;

import org.springframework.boot.autoconfigure.condition.ConditionalOnResource;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * Serves the React 19 Vite SPA index.html for client-side routes ONLY when
 * deployed as a unified container containing static assets. Disabled automatically
 * when Spring Boot runs as a standalone backend API service.
 */
@Controller
@ConditionalOnResource(resources = "classpath:/static/index.html")
public class SpaForwardController {

  @RequestMapping(value = "/{path:[^\\.]*}")
  public String forwardRoot() {
    return "forward:/index.html";
  }
}
